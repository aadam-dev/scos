-- What the member test round found: hours counted in the wrong semester, a declined
-- person with no way forward, new members missing from meetings already planned, and
-- people who couldn't finish their own tasks.

-- 1. Hours belong to the day of the service, not the day someone wrote them down.
create or replace function public.refresh_hours_log_for_activity(p_activity_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.hours_log where source_type = 'activity' and source_id = p_activity_id;
  insert into public.hours_log (member_id, source_type, source_id, minutes, semester_key, logged_at)
  select ap.member_id, 'activity', a.id, ap.claimed_minutes,
    to_char(a.date, 'YYYY') || case when extract(month from a.date) <= 6 then '-S1' else '-S2' end,
    a.date + time '12:00' at time zone 'UTC'
  from public.activity_participants ap
  join public.activities a on a.id = ap.activity_id
  where a.id = p_activity_id
    and a.lifecycle_status in ('logged', 'exported', 'submitted_to_iou', 'iou_reviewed')
    and ap.claimed_minutes > 0;
end;
$$;

update public.hours_log h
set logged_at = a.date + time '12:00' at time zone 'UTC'
from public.activities a
where h.source_type = 'activity' and h.source_id = a.id;

-- 2. Declining says why, and the person may ask again, there or somewhere else.
alter table public.membership_requests add column if not exists decision_note text
  check (decision_note is null or char_length(decision_note) <= 500);

drop function if exists public.decide_membership_request(uuid, boolean);
create function public.decide_membership_request(p_request uuid, p_approve boolean, p_note text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  req record;
  applicant record;
  note text := nullif(left(trim(coalesce(p_note, '')), 500), '');
begin
  select * into req from public.membership_requests where id = p_request for update;
  if req.id is null then raise exception 'Request not found.'; end if;
  if not public.can_admin_committee(req.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can decide this request.';
  end if;
  if req.status <> 'pending' then raise exception 'This request has already been decided.'; end if;

  select * into applicant from public.profiles where id = req.user_id for update;
  if applicant.id is null then raise exception 'The applicant no longer has an account.'; end if;
  if p_approve and applicant.membership_status <> 'pending_review' then
    raise exception 'This person is already a member or was removed. An IOU officer can help.';
  end if;

  update public.membership_requests
    set status = (case when p_approve then 'approved' else 'rejected' end)::public.membership_request_status,
        reviewed_by = actor, reviewed_at = now(), decision_note = case when p_approve then null else note end
    where id = req.id;

  if p_approve then
    update public.profiles
      set committee_id = req.committee_id, membership_status = 'active', joined_date = coalesce(joined_date, current_date),
          status_reason = null, status_changed_at = now(), status_changed_by = actor
      where id = applicant.id;
  end if;

  insert into public.membership_events (profile_id, committee_id, action, from_status, to_status, reason, actor_id)
  values (applicant.id, req.committee_id, case when p_approve then 'approved' else 'rejected' end,
          applicant.membership_status::text, case when p_approve then 'active' else applicant.membership_status::text end,
          case when p_approve then null else note end, actor);
  return case when p_approve then 'approved' else 'rejected' end;
end;
$$;
revoke all on function public.decide_membership_request(uuid, boolean, text) from public, anon;
grant execute on function public.decide_membership_request(uuid, boolean, text) to authenticated, service_role;

create or replace function public.ask_to_join(p_committee uuid, p_message text, p_positions text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me record;
begin
  select id, membership_status, committee_id into me from public.profiles where id = auth.uid() for update;
  if me.id is null or me.membership_status <> 'pending_review' or me.committee_id is not null then
    raise exception 'You already have a committee. Speak to your chair if that is wrong.';
  end if;
  if exists (select 1 from public.membership_requests where user_id = me.id and status = 'pending') then
    raise exception 'You already have a request waiting for an answer.';
  end if;
  if not exists (select 1 from public.committees where id = p_committee and is_active) then
    raise exception 'That committee isn''t taking members on SCOS.';
  end if;
  if char_length(trim(coalesce(p_message, ''))) not between 40 and 2000 or coalesce(cardinality(p_positions), 0) <> 2 then
    raise exception 'Write a few sentences about yourself and pick two positions.';
  end if;
  insert into public.membership_requests (committee_id, user_id, status, message, positions, created_at)
  values (p_committee, me.id, 'pending', trim(p_message), p_positions, now())
  on conflict (committee_id, user_id) do update
    set status = 'pending', message = excluded.message, positions = excluded.positions,
        created_at = now(), reviewed_by = null, reviewed_at = null, decision_note = null;
end;
$$;
revoke all on function public.ask_to_join(uuid, text, text[]) from public, anon;
grant execute on function public.ask_to_join(uuid, text, text[]) to authenticated, service_role;

-- 3. Someone who joins is invited to the whole-committee meetings already planned.
create or replace function public.invite_new_member_to_meetings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.committee_id is null or new.membership_status <> 'active' or new.platform_role = 'officer' then return null; end if;
  if tg_op = 'UPDATE' and old.membership_status = 'active' and old.committee_id is not distinct from new.committee_id then return null; end if;
  insert into public.meeting_participants (meeting_id, profile_id, role)
  select m.id, new.id, 'member'
  from public.meetings m
  where m.committee_id = new.committee_id and m.visibility = 'committee'
    and m.status in ('draft', 'scheduled') and m.scheduled_at > now()
  on conflict (meeting_id, profile_id) do nothing;
  return null;
end;
$$;
revoke all on function public.invite_new_member_to_meetings() from public, anon, authenticated;
drop trigger if exists trg_profiles_invite_to_meetings on public.profiles;
create trigger trg_profiles_invite_to_meetings
after insert or update of membership_status, committee_id on public.profiles
for each row execute function public.invite_new_member_to_meetings();

-- 4. Whoever looks after a task can start it, finish it and reopen it. Nothing else about it.
create or replace function public.move_my_task(p_item uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status is null or p_status not in ('active', 'completed') then raise exception 'Choose started or done.'; end if;
  update public.planning_items i set status = p_status::public.planning_status
  from public.profiles p
  where i.id = p_item and i.owner_id = auth.uid() and i.status in ('planned', 'scheduled', 'active', 'completed')
    and p.id = auth.uid() and p.membership_status = 'active' and p.committee_id = i.committee_id;
  if not found then raise exception 'Only the person looking after this can move it.'; end if;
end;
$$;
revoke all on function public.move_my_task(uuid, text) from public, anon;
grant execute on function public.move_my_task(uuid, text) to authenticated, service_role;
