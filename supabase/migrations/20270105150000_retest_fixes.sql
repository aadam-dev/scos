-- What an independent retest found: handover for people who hold a position, committees left without a chair,
-- amounts that aren't numbers, audit entries written by hand, and logs that vanish after a transfer.

CREATE OR REPLACE FUNCTION public.hand_over(p_term text, p_chair uuid, p_secretary uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor uuid := auth.uid();
  home uuid := public.current_user_committee_id();
  term text := left(trim(coalesce(p_term, '')), 80);
  person record;
  next_role text;
begin
  if home is null or not public.is_committee_admin() then raise exception 'Only the chair or secretary can hand the committee over.'; end if;
  if char_length(term) < 3 then raise exception 'Say which semester this is for.'; end if;
  if p_chair is null and p_secretary is null then raise exception 'Name the new chair, the new secretary, or both.'; end if;
  if p_chair = p_secretary then raise exception 'Choose two different people. One person can''t be both chair and secretary.'; end if;
  if p_chair is not null and public.current_user_role()::text <> 'chair' and not public.is_sc_officer() then
    raise exception 'Only the chair or an IOU officer can name the next chair.';
  end if;
  if p_chair is null and exists (select 1 from public.profiles where id = p_secretary and role = 'chair') then
    raise exception 'Name the next chair too, or the committee is left without one.';
  end if;
  -- One change of roles at a time per committee. Whoever waited is checked again: they may have just handed it over.
  perform 1 from public.committees where id = home for update;
  if not public.is_committee_admin() or (p_chair is not null and public.current_user_role()::text <> 'chair' and not public.is_sc_officer()) then
    raise exception 'The committee has just been handed over. Reload the page.';
  end if;
  perform 1 from public.profiles where committee_id = home for update;
  if (select count(*) from public.profiles where id in (p_chair, p_secretary) and committee_id = home and membership_status = 'active' and platform_role is distinct from 'officer')
     <> (p_chair is not null)::int + (p_secretary is not null)::int then
    raise exception 'Choose active members of this committee.';
  end if;

  for person in
    select id, role::text as role, "position"::text as pos from public.profiles
    where committee_id = home and (id in (p_chair, p_secretary)
      or (p_chair is not null and role = 'chair') or (p_secretary is not null and role = 'secretary'))
    order by id = actor -- last, or they lose the right to change the others halfway through
  loop
    next_role := case when person.id = p_chair then 'chair' when person.id = p_secretary then 'secretary' else 'member' end;
    continue when next_role = person.role;
    update public.profiles set role = next_role::public.committee_role, "position" = 'none' where id = person.id;
    insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, from_position, to_position, reason, actor_id)
    values (person.id, home, 'role_changed', person.role, next_role, person.pos, 'none', 'Handover: ' || term, actor);
  end loop;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, committee_id, source, meta)
  values (actor, 'term.rollover', 'committee', home, home, 'app', jsonb_build_object('term_label', term, 'new_chair_id', p_chair, 'new_secretary_id', p_secretary));
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_member_role(p_profile uuid, p_role committee_role, p_position committee_position, p_reason text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor uuid := auth.uid();
  target record;
begin
  -- One change of roles at a time per committee, so two chairs can't both step down at once.
  perform 1 from public.committees where id = (select committee_id from public.profiles where id = p_profile) for update;
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null then raise exception 'Member not found.'; end if;
  if not public.can_admin_committee(target.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can change roles.';
  end if;
  if target.platform_role = 'officer' and not public.is_sc_officer() then raise exception 'Only an IOU officer can change an officer''s role.'; end if;
  if target.membership_status <> 'active' then raise exception 'Only an active member can hold a role.'; end if;
  if p_profile = actor and not public.is_sc_officer() and p_role <> 'member' and p_role <> target.role then
    raise exception 'You can step down, but not give yourself a different role.';
  end if;
  if target.role = p_role and target."position" = p_position then return 'unchanged'; end if;
  perform public.guard_chair_appointment(target.role, p_role);
  if target.role = 'chair' and p_role <> 'chair' and not public.is_sc_officer()
     and not exists (select 1 from public.profiles where committee_id = target.committee_id and role = 'chair' and membership_status = 'active' and id <> target.id) then
    raise exception 'The committee would have no chair. Open Handover and name the next one.';
  end if;

  update public.profiles set role = p_role, "position" = p_position where id = target.id;
  insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, from_position, to_position, reason, actor_id)
  values (target.id, target.committee_id, 'role_changed', target.role::text, p_role::text, target."position"::text, p_position::text,
          nullif(trim(coalesce(p_reason, '')), ''), actor);
  return 'changed';
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_member_status(p_profile uuid, p_status text, p_reason text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor uuid := auth.uid();
  target record;
  reason text := nullif(trim(coalesce(p_reason, '')), '');
  act text;
begin
  if p_status not in ('active', 'suspended', 'former') then raise exception 'Unknown membership status.'; end if;
  if p_profile = actor then raise exception 'You can''t change your own membership. Ask another officer of the committee or an IOU officer.'; end if;
  perform 1 from public.committees where id = (select committee_id from public.profiles where id = p_profile) for update;
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null then raise exception 'Member not found.'; end if;
  if not public.can_admin_committee(target.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can change this membership.';
  end if;
  if target.role = 'chair' and not public.is_sc_officer() then
    raise exception 'Only an IOU officer can suspend or remove the committee chair.';
  end if;
  if target.platform_role = 'officer' and not public.is_sc_officer() then
    raise exception 'Only an IOU officer can change an officer''s membership.';
  end if;
  if target.membership_status::text = p_status then raise exception 'Nothing to change.'; end if;

  if p_status = 'suspended' then
    if target.membership_status <> 'active' then raise exception 'Only an active member can be suspended.'; end if;
    if reason is null or char_length(reason) < 3 then raise exception 'Give a reason for the suspension.'; end if;
    act := 'suspended';
  elsif p_status = 'former' then
    if target.membership_status not in ('active', 'suspended') then raise exception 'Only a member can be removed from the committee.'; end if;
    if reason is null or char_length(reason) < 3 then raise exception 'Give a reason for removing them from the committee.'; end if;
    act := 'offboarded';
  else
    if target.membership_status not in ('suspended', 'former') then raise exception 'Only a suspended or former member can be reinstated.'; end if;
    act := 'reinstated';
  end if;

  update public.profiles
    set membership_status = p_status::public.membership_status,
        role = case when p_status = 'former' then 'member'::public.committee_role else role end,
        "position" = case when p_status = 'former' then 'none'::public.committee_position else "position" end,
        status_reason = reason, status_changed_at = now(), status_changed_by = actor
    where id = target.id;

  insert into public.membership_events (profile_id, committee_id, action, from_status, to_status, from_role, to_role, from_position, to_position, reason, actor_id)
  values (target.id, target.committee_id, act, target.membership_status::text, p_status,
          target.role::text, case when p_status = 'former' then 'member' else target.role::text end,
          target."position"::text, case when p_status = 'former' then 'none' else target."position"::text end,
          reason, actor);
  return act;
end;
$function$;

CREATE OR REPLACE FUNCTION public.correct_member(p_profile uuid, p_name text, p_joined date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  target public.profiles;
  v_name text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
begin
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null or not public.can_admin_committee(target.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can correct this.' using errcode = '42501';
  end if;
  if target.id = auth.uid() and not public.is_sc_officer() then raise exception 'Someone else in the committee has to correct your own details.'; end if;
  if target.platform_role = 'officer' and not public.is_sc_officer() then raise exception 'Only an IOU officer can correct an officer''s details.'; end if;
  if v_name is null or length(v_name) not between 2 and 120 then raise exception 'Write their full name.'; end if;
  if p_joined is null or p_joined > current_date or p_joined < date '2000-01-01' then raise exception 'Pick the day they joined.'; end if;
  if target.full_name = v_name and target.joined_date is not distinct from p_joined then return 'unchanged'; end if;
  update public.profiles set full_name = v_name, joined_date = p_joined where id = target.id;
  return 'changed';
end $function$;

CREATE OR REPLACE FUNCTION public.funding_received(p_id uuid, p_on date, p_amount numeric, p_seen timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f public.funding_requests; v_had numeric;
begin
  if not public.is_money_person() then raise exception 'The treasurer, chair or secretary confirms it.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id and committee_id = public.current_user_committee_id() for update;
  if not found then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
  v_had := coalesce(f.received_amount, 0);
  -- The rest may come later, so a part payment can be added to. Only from a page that shows the first part.
  if not (f.status = 'approved' or (f.status = 'received' and p_seen is not null and v_had < f.approved)) then raise exception 'This is not waiting for money.' using errcode = 'P0001'; end if;
  if p_seen is not null and f.updated_at is distinct from p_seen then raise exception 'This has changed since you opened it. Reload the page and look at it again.' using errcode = 'P0001'; end if;
  if p_on is null or p_on > current_date or p_on < f.decided_at::date then raise exception 'Pick the day it arrived.' using errcode = 'P0001'; end if;
  if p_amount is null or p_amount = 'NaN' or round(p_amount, 2) <= 0 or v_had + round(p_amount, 2) > f.approved then raise exception 'It can''t be more than the USD % still to come.', to_char(f.approved - v_had, 'FM999,999,990.00') using errcode = 'P0001'; end if;
  insert into public.finance_entries (committee_id, campaign, entry_type, amount, currency, note, created_by, funding_id, created_at)
  values (f.committee_id, f.title, 'in', round(p_amount, 2), 'USD', 'Funding from IOU', auth.uid(), f.id, case when p_on = current_date then now() else p_on + time '12:00' end);
  update public.funding_requests set status = 'received', received_on = coalesce(f.received_on, p_on), received_amount = v_had + round(p_amount, 2), updated_at = now() where id = f.id;
  perform public.note_in_audit('funding.received', 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', round(p_amount, 2)));
end $function$;

CREATE OR REPLACE FUNCTION public.guard_awareness_extension()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_due timestamptz;
begin
  if auth.uid() is null then return new; end if;
  if new.funds is not null and new.funds <> '{}'::jsonb and (tg_op = 'INSERT' or new.funds is distinct from old.funds) then
    if exists (select 1 from unnest(array['collected', 'spent']) k where new.funds ? k and case when jsonb_typeof(new.funds -> k) = 'number' then (new.funds ->> k)::numeric not between 0 and 1000000 else true end) then
      raise exception 'Check the amounts.' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.deadline_override is not distinct from old.deadline_override then return new; end if;
  if tg_op = 'INSERT' and new.deadline_override is null then return new; end if;
  if not public.is_sc_officer() then raise exception 'Only SC Officers can give more time.' using errcode = '42501'; end if;
  if new.deadline_override is null then raise exception 'More time that was given can''t be taken back.' using errcode = 'P0001'; end if;
  if new.status not in ('draft', 'returned') then raise exception 'This report has already been sent.' using errcode = 'P0001'; end if;
  select deadline into v_due from public.awareness_cycles where id = new.cycle_id;
  if tg_op = 'UPDATE' then v_due := greatest(v_due, old.deadline_override); end if;
  if new.deadline_override <= now() or new.deadline_override <= v_due then
    raise exception 'Pick a day after the current deadline, and still to come.' using errcode = 'P0001';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.invite_new_member_to_meetings()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.committee_id is null or new.membership_status <> 'active' or new.platform_role = 'officer' then return null; end if;
  if tg_op = 'UPDATE' and old.membership_status = 'active' and old.committee_id is not distinct from new.committee_id then return null; end if;
  -- Moved to another committee: the old one's meetings to come are no longer theirs.
  if tg_op = 'UPDATE' and old.committee_id is distinct from new.committee_id then
    delete from public.meeting_participants p using public.meetings m
    where p.profile_id = new.id and m.id = p.meeting_id and m.committee_id = old.committee_id and m.visibility = 'committee' and m.status in ('draft', 'scheduled') and m.scheduled_at > now();
  end if;
  insert into public.meeting_participants (meeting_id, profile_id, role)
  select m.id, new.id, 'member'
  from public.meetings m
  where m.committee_id = new.committee_id and m.visibility = 'committee'
    and m.status in ('draft', 'scheduled') and m.scheduled_at > now()
  on conflict (meeting_id, profile_id) do nothing;
  return null;
end;
$function$;

drop function public.change_rep_meeting(uuid, text, timestamptz, text, text);
CREATE OR REPLACE FUNCTION public.change_rep_meeting(p_meeting uuid, p_title text, p_starts timestamp with time zone, p_link text, p_agenda text, p_was timestamptz)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- True when the day or time moved, so everyone can be told.
declare m public.rep_meetings;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can change an All Rep meeting.' using errcode = '42501'; end if;
  select * into m from public.rep_meetings where id = p_meeting for update;
  if not found then raise exception 'Meeting not found.' using errcode = 'P0001'; end if;
  if m.opened_at is not null then raise exception 'Check-in has been opened, so this meeting stays as it is.' using errcode = 'P0001'; end if;
  -- A page opened before someone moved the meeting would quietly move it back.
  if p_was is distinct from m.starts_at then raise exception 'This meeting was moved since you opened the page. Reload it and look again.' using errcode = 'P0001'; end if;
  if p_starts is null or (p_starts is distinct from m.starts_at and (p_starts < now() - interval '1 hour' or p_starts > now() + interval '2 years')) then raise exception 'Pick a day and time that are still to come.' using errcode = 'P0001'; end if;
  update public.rep_meetings set title = trim(p_title), starts_at = p_starts, link = nullif(trim(p_link), ''), agenda = nullif(trim(p_agenda), '') where id = m.id;
  perform public.note_in_audit('rep_meeting.changed', 'rep_meeting', m.id, null, null, jsonb_build_object('title', trim(p_title), 'starts_at', p_starts));
  return p_starts is distinct from m.starts_at;
end $function$;
revoke all on function public.change_rep_meeting(uuid, text, timestamptz, text, text, timestamptz) from public, anon;
grant execute on function public.change_rep_meeting(uuid, text, timestamptz, text, text, timestamptz) to authenticated, service_role;

-- "Not a number" counts as larger than everything, so a lower limit alone lets it in.
alter table public.funding_lines add constraint funding_lines_real_numbers check (quantity <= 1e7 and unit_cost <= 1e12 and usd <= 1e7);
alter table public.funding_requests add constraint funding_requests_real_numbers check (rate <= 1e9 and own_share <= 1e12 and asked <= 1e9 and approved <= 1e9 and returned <= 1e9 and received_amount <= 1e9);
alter table public.funding_pots add constraint funding_pots_real_number check (amount <= 1e9);
alter table public.finance_entries add constraint finance_entries_real_numbers check (amount <= 1e9 and local_amount <= 1e14 and rate <= 1e9);

-- A wrong entry comes out through remove_finance_entry, which asks why.
revoke delete, truncate on public.finance_entries from authenticated, anon;

-- Only the server writes to the audit trail, and it says who acted. Nobody can add a line of their own.
drop policy if exists "audit log insert own actions" on public.audit_log;
revoke insert, update, delete, truncate on public.audit_log from authenticated, anon;

-- Your own logs stay yours to read after you move to another committee.
create policy "activities own read" on public.activities for select to authenticated
  using (created_by = (select auth.uid()) and (select public.is_active_member()));

-- Members may read only their own mark, so the number who came is counted for them.
create or replace function public.meeting_turnout(p_meetings uuid[])
returns table (meeting_id uuid, present bigint)
language sql
stable
security definer
set search_path = public
as $$
  select a.meeting_id, count(*) from public.attendance a join public.meetings m on m.id = a.meeting_id
  where a.meeting_id = any(p_meetings) and a.status = 'present'
    and (public.is_sc_officer() or (public.is_active_member() and m.committee_id = public.current_user_committee_id() and (m.visibility = 'committee'
      or public.is_committee_admin() or exists (select 1 from public.meeting_participants p where p.meeting_id = m.id and p.profile_id = auth.uid()))))
  group by a.meeting_id
$$;
revoke all on function public.meeting_turnout(uuid[]) from public, anon;
grant execute on function public.meeting_turnout(uuid[]) to authenticated, service_role;
