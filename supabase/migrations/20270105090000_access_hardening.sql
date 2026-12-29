-- Test round 1. Rules the screens already followed, now kept by the database too: a signed-in
-- person can call it directly, so a check in the app alone does not protect anything.

-- ---------- 1. committees: only an officer moves people, only a chair or officer names a chair ----------
create or replace function public.guard_chair_appointment(p_from public.committee_role, p_to public.committee_role)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if 'chair' in (p_from::text, p_to::text) and not public.is_sc_officer() and public.current_user_role()::text is distinct from 'chair' then
    raise exception 'Only the chair or an IOU officer can appoint or change the chair.';
  end if;
end $$;
revoke all on function public.guard_chair_appointment(public.committee_role, public.committee_role) from public, anon, authenticated;

create or replace function public.set_member_role(p_profile uuid, p_role public.committee_role, p_position public.committee_position, p_reason text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  actor uuid := auth.uid();
  target record;
begin
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null then raise exception 'Member not found.'; end if;
  if not public.can_admin_committee(target.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can change roles.';
  end if;
  if target.membership_status <> 'active' then raise exception 'Only an active member can hold a role.'; end if;
  if p_profile = actor and not public.is_sc_officer() and p_role <> 'member' and p_role <> target.role then
    raise exception 'You can step down, but not give yourself a different role.';
  end if;
  if target.role = p_role and target."position" = p_position then return 'unchanged'; end if;
  perform public.guard_chair_appointment(target.role, p_role);

  update public.profiles set role = p_role, "position" = p_position where id = target.id;
  insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, from_position, to_position, reason, actor_id)
  values (target.id, target.committee_id, 'role_changed', target.role::text, p_role::text, target."position"::text, p_position::text,
          nullif(trim(coalesce(p_reason, '')), ''), actor);
  return 'changed';
end $$;

create or replace function public.guard_roster_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (tg_op = 'INSERT' or new.suggested_role is distinct from old.suggested_role or new.email is distinct from old.email) then
    perform public.guard_chair_appointment(case when tg_op = 'UPDATE' then old.suggested_role end, new.suggested_role);
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_roster_role on public.committee_roster;
create trigger trg_guard_roster_role before insert or update on public.committee_roster for each row
  when (new.status = 'invited') execute function public.guard_roster_role();

create or replace function public.transfer_member(p_profile uuid, p_target_committee uuid, p_reason text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  actor uuid := auth.uid();
  target record;
begin
  if not public.is_sc_officer() then raise exception 'Only an IOU officer can move someone to another committee.' using errcode = '42501'; end if;
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null then raise exception 'Member not found.'; end if;
  if target.membership_status <> 'active' then raise exception 'Only an active member can be transferred.'; end if;
  if target.committee_id = p_target_committee then raise exception 'They are already in that committee.'; end if;
  if not exists (select 1 from public.committees c where c.id = p_target_committee) then raise exception 'Committee not found.'; end if;

  update public.profiles set committee_id = p_target_committee, role = 'member', "position" = 'none',
    status_changed_at = now(), status_changed_by = actor where id = target.id;
  insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, reason, actor_id)
  values (target.id, target.committee_id, 'transferred_out', target.role::text, 'member', nullif(trim(coalesce(p_reason, '')), ''), actor),
         (target.id, p_target_committee, 'transferred_in', target.role::text, 'member', nullif(trim(coalesce(p_reason, '')), ''), actor);
  return 'transferred';
end $$;

-- No screen edits a committee's own row: semesters have their own function, officers keep their policy.
drop policy if exists "admin update committee" on public.committees;

-- ---------- 2. email and notifications: only SCOS writes them ----------
drop policy if exists "email events admin insert" on public.email_events;
revoke insert, update, delete on public.email_events from authenticated, anon;

-- The sender's words come from SCOS's own catalogue, so only the server may call this. It says who is acting.
drop function if exists public.notify_event(text, text, text, text, text, text, uuid, uuid, text, text);
create function public.notify_event(p_audience text, p_category text, p_type text, p_title text, p_body text, p_href text default null, p_committee uuid default null, p_member uuid default null, p_priority text default 'normal', p_email_subject text default null, p_actor uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := coalesce(auth.uid(), p_actor);
  v_actor_committee uuid;
  v_officer boolean := false;
  v_admin boolean := false;
  v_mandatory boolean := p_category in ('record', 'awareness', 'account');
  v_daily timestamptz;
  v_recipients uuid[];
  v_delivered int := 0;
  v_emails uuid[] := '{}';
  r record;
  v_email_id uuid;
begin
  if p_audience not in ('member', 'admins', 'committee', 'treasurer', 'officers', 'chairs', 'everyone') then
    raise exception 'Unknown audience %', p_audience;
  end if;

  -- Who may reach whom. Scheduled jobs (nobody acting) and officers may reach anyone.
  if v_actor is not null then
    select a.committee_id, a.platform_role = 'officer' and a.membership_status = 'active', a.membership_status = 'active' and a.role in ('chair', 'secretary')
      into v_actor_committee, v_officer, v_admin from public.profiles a where a.id = v_actor;
    if not found then raise exception 'Unknown sender.'; end if;
  end if;
  if v_actor is not null and not coalesce(v_officer, false) then
    if p_audience in ('chairs', 'everyone') then
      raise exception 'Only an IOU SC Officer can notify every committee.';
    end if;
    if p_audience in ('member', 'admins', 'committee', 'treasurer')
       and (p_committee is null or p_committee is distinct from v_actor_committee)
       -- An applicant may tell the chair and secretary of the committee they asked to join.
       and not (
         p_audience = 'admins'
         and exists (
           select 1 from public.membership_requests mr
           where mr.user_id = v_actor and mr.committee_id = p_committee and mr.status = 'pending'
         )
       ) then
      raise exception 'You can only notify people in your own committee.';
    end if;
    if p_audience = 'committee' and not v_admin then
      raise exception 'Only a chair or secretary can notify the whole committee.';
    end if;
    if p_audience = 'officers' and not v_admin then
      raise exception 'Only a chair or secretary can notify the IOU SC Officers.';
    end if;
    -- One person: they must belong to your committee, or have applied to it.
    if p_audience = 'member' and not exists (
      select 1 from public.profiles t
      where t.id = p_member
        and (
          t.committee_id = v_actor_committee
          or exists (
            select 1 from public.membership_requests mr
            where mr.user_id = t.id and mr.committee_id = v_actor_committee
          )
        )
    ) then
      raise exception 'You can only notify people in your own committee.';
    end if;
  end if;

  select array_agg(distinct p.id) into v_recipients
  from public.profiles p
  where coalesce(p.membership_status::text, 'active') <> 'suspended'
    and p.id is distinct from v_actor
    and case p_audience
      when 'member' then p.id = p_member
      when 'admins' then p.committee_id = p_committee and p.role in ('chair', 'secretary')
      when 'committee' then p.committee_id = p_committee and coalesce(p.membership_status::text, 'active') = 'active'
      when 'treasurer' then p.committee_id = p_committee and (p.position = 'treasurer' or p.role = 'chair')
      when 'officers' then p.platform_role = 'officer'
      when 'chairs' then p.role = 'chair' and (p_committee is null or p.committee_id = p_committee)
      when 'everyone' then p.membership_status = 'active'
    end;

  if v_recipients is null then
    return jsonb_build_object('delivered', 0, 'emails', '[]'::jsonb);
  end if;

  -- The daily digest goes out at 08:00 Ghana time (UTC).
  v_daily := date_trunc('day', now()) + interval '8 hours';
  if v_daily <= now() then
    v_daily := v_daily + interval '1 day';
  end if;

  for r in
    select p.id, p.email, p.committee_id,
           coalesce(np.in_app, true) as in_app,
           coalesce(np.email, 'instant') as email_pref
    from public.profiles p
    left join public.notification_preferences np on np.user_id = p.id and np.category = p_category
    where p.id = any (v_recipients)
  loop
    if r.in_app or v_mandatory then
      insert into public.notifications (committee_id, recipient_id, type, title, body, href, category, priority, actor_id)
      values (coalesce(p_committee, r.committee_id), r.id, p_type, p_title, p_body, p_href, p_category, p_priority, v_actor);
      v_delivered := v_delivered + 1;
    end if;

    if r.email is not null and (r.email_pref <> 'off' or v_mandatory) then
      insert into public.email_events (committee_id, recipient_id, to_email, subject, template, payload, status, scheduled_for)
      values (
        coalesce(p_committee, r.committee_id), r.id, r.email, coalesce(p_email_subject, 'SCOS: ' || p_title), 'notification',
        jsonb_build_object('title', p_title, 'body', p_body, 'href', p_href, 'category', p_category), 'queued',
        case when r.email_pref = 'daily' and not v_mandatory then v_daily else now() end
      )
      returning id into v_email_id;
      if r.email_pref <> 'daily' or v_mandatory then
        v_emails := v_emails || v_email_id;
      end if;
    end if;
  end loop;

  insert into public.audit_log (actor_id, committee_id, action, entity_type, entity_id, source, meta)
  values (
    v_actor, p_committee, 'notification.send', 'notification', null, case when v_actor is null then 'system' else 'db' end,
    jsonb_build_object('type', p_type, 'category', p_category, 'audience', p_audience, 'recipients', coalesce(array_length(v_recipients, 1), 0), 'title', p_title)
  );

  return jsonb_build_object('delivered', v_delivered, 'emails', to_jsonb(v_emails));
end $$;
revoke all on function public.notify_event(text, text, text, text, text, text, uuid, uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.notify_event(text, text, text, text, text, text, uuid, uuid, text, text, uuid) to service_role;

-- ---------- 3. check-in: the code, the invitation and the number of tries are checked here ----------
create table if not exists public.meeting_codes (
  meeting_id uuid primary key references public.meetings (id) on delete cascade deferrable initially deferred,
  code_hash text not null
);
alter table public.meeting_codes enable row level security;
revoke all on public.meeting_codes from public, anon, authenticated;
insert into public.meeting_codes (meeting_id, code_hash) select id, session_code_hash from public.meetings where session_code_hash is not null on conflict do nothing;

-- Members can read a meeting, so its scrambled code is kept somewhere they can't.
create or replace function public.keep_meeting_code()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.session_code_hash is not null then
    insert into public.meeting_codes (meeting_id, code_hash) values (new.id, new.session_code_hash)
      on conflict (meeting_id) do update set code_hash = excluded.code_hash;
    new.session_code_hash := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_keep_meeting_code on public.meetings;
create trigger trg_keep_meeting_code before insert or update of session_code_hash on public.meetings for each row execute function public.keep_meeting_code();
update public.meetings set session_code_hash = session_code_hash where session_code_hash is not null;

create or replace function public.meeting_code_is(p_meeting uuid, p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.meeting_codes c, unnest(array[trim(p_code), upper(trim(p_code)), lower(trim(p_code))]) as t (code)
    where c.meeting_id = p_meeting and t.code <> '' and c.code_hash = encode(sha256(convert_to(p_meeting::text || ':' || t.code, 'UTF8')), 'hex'))
$$;
revoke all on function public.meeting_code_is(uuid, text) from public, anon, authenticated;

-- For the check-in screen: is this the code the organiser chose?
create or replace function public.organiser_code_check(p_meeting uuid, p_code text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_manage_meeting(p_meeting) and public.meeting_code_is(p_meeting, p_code)
$$;
revoke all on function public.organiser_code_check(uuid, text) from public, anon;
grant execute on function public.organiser_code_check(uuid, text) to authenticated;

-- Answers with a word instead of an error, so a wrong try still counts.
create or replace function public.check_in(p_meeting uuid, p_code text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  m public.meetings;
  v_id uuid;
begin
  if me is null or not public.is_active_member() then raise exception 'Only active members can check in.' using errcode = '42501'; end if;
  select * into m from public.meetings where id = p_meeting and committee_id = public.current_user_committee_id();
  if not found or not public.can_read_meeting(p_meeting) then return 'not_found'; end if;
  if m.opened_at is null or m.closed_at is not null or (m.session_expires_at is not null and m.session_expires_at <= now()) then return 'closed'; end if;
  if m.attendance_mode::text = 'code' then
    if not public.hit_rate_limit('checkin:' || p_meeting || ':' || me, 5, 600) then return 'too_many'; end if;
    if not public.meeting_code_is(p_meeting, coalesce(p_code, '')) then return 'wrong_code'; end if;
  end if;
  insert into public.attendance (meeting_id, member_id, status, marked_via, marked_at)
    values (p_meeting, me, 'present', m.attendance_mode, now())
    on conflict (meeting_id, member_id) do nothing returning id into v_id;
  return case when v_id is null then 'already' else 'ok' end;
end $$;
revoke all on function public.check_in(uuid, text) from public, anon;
grant execute on function public.check_in(uuid, text) to authenticated;

drop policy if exists "attendance insert self when meeting open" on public.attendance;
drop policy if exists "attendance member update own open row" on public.attendance;

-- ---------- 4. names and join dates: yours to give once, then the committee's to correct ----------
-- Approval fills in a join date, so an empty date never meant "not asked yet" and new members were never
-- shown "Your details". This says when they confirmed them.
alter table public.profiles add column if not exists details_confirmed_at timestamptz;
update public.profiles set details_confirmed_at = now() where details_confirmed_at is null and orientation_completed_at is not null and joined_date is not null;

create or replace function public.prevent_profile_privilege_escalation()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_sc_officer() then
    return new;
  end if;
  if new.membership_status is distinct from old.membership_status
     or new.committee_id is distinct from old.committee_id
     or new.role is distinct from old.role
     or new.email is distinct from old.email
     or new.status_reason is distinct from old.status_reason
     or new.status_changed_at is distinct from old.status_changed_at
     or new.status_changed_by is distinct from old.status_changed_by then
    raise exception 'Membership, committee and role changes go through the Members page.';
  end if;
  -- A certificate prints the name and rewards count from the join date.
  if old.details_confirmed_at is not null and new.details_confirmed_at is distinct from old.details_confirmed_at then
    raise exception 'Your details are already confirmed.';
  end if;
  -- Both are settled once confirmed, or once a certificate carries the name.
  if (new.full_name is distinct from old.full_name or new.joined_date is distinct from old.joined_date)
     and (old.details_confirmed_at is not null or exists (select 1 from public.certificates c where c.member_id = old.id)) then
    raise exception 'Ask your chair or secretary to correct your name or the date you joined.';
  end if;
  return new;
end $$;

create or replace function public.correct_member(p_profile uuid, p_name text, p_joined date)
returns text language plpgsql security definer set search_path = public as $$
declare
  target public.profiles;
  v_name text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
begin
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null or not public.can_admin_committee(target.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can correct this.' using errcode = '42501';
  end if;
  if target.id = auth.uid() and not public.is_sc_officer() then raise exception 'Someone else in the committee has to correct your own details.'; end if;
  if v_name is null or length(v_name) not between 2 and 120 then raise exception 'Write their full name.'; end if;
  if p_joined is null or p_joined > current_date or p_joined < date '2000-01-01' then raise exception 'Pick the day they joined.'; end if;
  if target.full_name = v_name and target.joined_date is not distinct from p_joined then return 'unchanged'; end if;
  update public.profiles set full_name = v_name, joined_date = p_joined where id = target.id;
  return 'changed';
end $$;
revoke all on function public.correct_member(uuid, text, date) from public, anon;
grant execute on function public.correct_member(uuid, text, date) to authenticated;

-- ---------- 5. Awareness Month: what was sent is what is judged ----------
create or replace function public.guard_awareness_document()
returns trigger language plpgsql security definer set search_path = public as $$
declare e record;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and new.entity_id is distinct from old.entity_id then
    raise exception 'A file stays with the record it was added to.' using errcode = 'insufficient_privilege';
  end if;
  if new.entity_type <> 'awareness_entry' or public.is_sc_officer() then return new; end if;
  select cycle_id, committee_id into e from public.awareness_entries where id = new.entity_id;
  if not found or e.committee_id is distinct from new.committee_id or e.committee_id is distinct from public.current_user_committee_id()
     or not public.awareness_editable(e.cycle_id, e.committee_id) then
    raise exception 'This evidence can''t be changed now.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists trg_awareness_document on public.documents;
create trigger trg_awareness_document before insert or update on public.documents for each row execute function public.guard_awareness_document();

create or replace function public.guard_awareness_tag()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and to_jsonb(new) - 'confirmed' is distinct from to_jsonb(old) - 'confirmed' then
    raise exception 'You can only confirm or decline a tag.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists trg_awareness_tag on public.awareness_entry_members;
create trigger trg_awareness_tag before update on public.awareness_entry_members for each row execute function public.guard_awareness_tag();

-- Whoever sends the report for sign-off prepared it, whatever the request says.
create or replace function public.stamp_awareness_preparer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_sc_officer() then return new; end if;
  if tg_op = 'UPDATE' and new.internal_status = 'chair_review' and old.internal_status is distinct from 'chair_review' then
    new.prepared_by := auth.uid();
  elsif tg_op = 'UPDATE' then
    new.prepared_by := old.prepared_by;
  end if;
  return new;
end $$;
drop trigger if exists trg_awareness_reports_a_preparer on public.awareness_reports;
create trigger trg_awareness_reports_a_preparer before update on public.awareness_reports for each row execute function public.stamp_awareness_preparer();

-- Copies of a sent report are filed by the server.
drop policy if exists "awareness versions insert" on public.awareness_report_versions;
revoke insert, update, delete on public.awareness_report_versions from authenticated, anon;

-- ---------- 6. files and hours ----------
create or replace function public.can_read_document(d public.documents)
returns boolean language plpgsql stable security definer set search_path = public set row_security = off as $$
declare e record;
begin
  if d.deleted_at is not null then return false; end if;
  -- Someone suspended or no longer a member keeps nothing, their own uploads included.
  if not (public.is_active_member() or public.is_sc_officer()) then return false; end if;
  if d.owner_id = auth.uid() then return true; end if;
  if d.access = 'admins' then return public.can_admin_committee(d.committee_id); end if;

  -- Evidence on a log: the people in it, their chair and secretary, and the officers once it has gone to IOU.
  if d.entity_type = 'activity' then
    select x.committee_id, x.created_by, x.lifecycle_status::text as stage into e from public.activities x where x.id = d.entity_id;
    if not found then return false; end if;
    if public.is_sc_officer() and e.stage in ('submitted_to_iou', 'iou_reviewed') then return true; end if;
    return e.committee_id = public.current_user_committee_id() and public.is_active_member()
      and (public.is_committee_admin() or e.created_by = auth.uid()
        or exists (select 1 from public.activity_participants p where p.activity_id = d.entity_id and p.member_id = auth.uid()));
  end if;

  if d.entity_type = 'awareness_entry' then
    select ae.cycle_id, ae.committee_id into e from public.awareness_entries ae where ae.id = d.entity_id;
    if not found then return false; end if;
    return (e.committee_id = public.current_user_committee_id() and public.is_active_member())
      or (public.is_sc_officer() and public.awareness_visible_to_officers(e.cycle_id, e.committee_id));
  end if;

  if d.entity_type = 'awareness_report' then
    select ar.cycle_id, ar.committee_id into e from public.awareness_reports ar where ar.id = d.entity_id;
    if not found then return false; end if;
    return (e.committee_id = public.current_user_committee_id() and public.is_active_member())
      or (public.is_sc_officer() and public.awareness_visible_to_officers(e.cycle_id, e.committee_id));
  end if;

  if d.entity_type in ('awareness_programme', 'programme') then return public.is_sc_officer(); end if;

  if d.entity_type = 'meeting' then
    if d.entity_id is null or not public.can_read_meeting(d.entity_id) then return false; end if;
    if public.can_manage_meeting(d.entity_id) or public.is_sc_officer() then return true; end if;
    if d.access = 'officers' then return false; end if;
    if d.access = 'participants' then return public.is_meeting_participant(d.entity_id); end if;
    return public.is_active_member();
  end if;

  -- A draft budget's quotes are the committee's own until it is sent.
  if d.entity_type = 'funding_request' then
    return (d.committee_id = public.current_user_committee_id() and public.is_money_person())
      or (public.is_sc_officer() and exists (select 1 from public.funding_requests f where f.id = d.entity_id and f.status <> 'draft'));
  end if;

  if d.entity_type = 'finance_entry' then
    return public.is_sc_officer()
      or (d.committee_id = public.current_user_committee_id() and public.is_active_member() and (public.is_committee_admin() or public.is_committee_treasurer()));
  end if;

  if d.access = 'officers' then return public.is_sc_officer(); end if;
  return public.is_sc_officer()
    or (d.committee_id is not null and d.committee_id = public.current_user_committee_id() and public.is_active_member());
end $$;

drop policy if exists "documents update owner or admin" on public.documents;
create policy "documents update owner or admin" on public.documents for update to authenticated
  using ((select public.is_sc_officer()) or ((select public.is_active_member()) and (owner_id = (select auth.uid()) or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin())))))
  with check ((select public.is_sc_officer()) or ((select public.is_active_member()) and (owner_id = (select auth.uid()) or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin())))));

-- Evidence has lived in `documents` since December; nothing adds to the old table any more.
drop policy if exists "activity media insert committee members" on public.activity_media;

create or replace function public.guard_asset_path()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and (new.storage_path not like new.committee_id::text || '/%' or new.storage_path ~ '(\.\.|%|\\)') then
    raise exception 'That file does not belong to this committee.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_asset_path on public.committee_assets;
create trigger trg_guard_asset_path before insert or update of storage_path, committee_id on public.committee_assets for each row execute function public.guard_asset_path();

-- Hours come from logs, by trigger.
drop policy if exists "hours log admin write" on public.hours_log;
revoke insert, update, delete on public.hours_log from authenticated, anon;

create or replace function public.guard_log_participant()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not exists (select 1 from public.activities a where a.id = new.activity_id and public.is_committee_member(new.member_id, a.committee_id)) then
    raise exception 'Only people in this committee can be on its log.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_log_participant on public.activity_participants;
create trigger trg_guard_log_participant before insert or update of member_id, activity_id on public.activity_participants for each row execute function public.guard_log_participant();

-- ---------- 7. the audit trail takes only the entries SCOS itself writes ----------
drop policy if exists "audit log insert own actions" on public.audit_log;
create policy "audit log insert own actions" on public.audit_log for insert to authenticated
  with check (
    actor_id = (select auth.uid()) and source = 'app'
    and ((select public.is_active_member()) or (select public.is_sc_officer()))
    and pg_column_size(meta) <= 8192
    and (action ~ '^(auth|evidence|export|document|meeting)\.[a-z_]+$'
      or (action ~ '^(term|member)\.[a-z_]+$' and ((select public.is_committee_admin()) or (select public.is_sc_officer()))))
    and ((select public.is_sc_officer()) or committee_id is null or committee_id = (select public.current_user_committee_id()))
  );

-- ---------- 8. announcements: a request that leaves out who it is for is not a way round the check ----------
CREATE OR REPLACE FUNCTION public.send_announcement(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_officer boolean := public.is_sc_officer();
  v_global boolean := coalesce(p ->> 'scope', '') = 'global';
  v_committee uuid := public.current_user_committee_id();
  v_ids uuid[] := array(select value::uuid from jsonb_array_elements_text(coalesce(p -> 'committee_ids', '[]'::jsonb)));
  a public.announcements; v_people uuid[]; v_emails uuid[];
begin
  if v_global and not v_officer then raise exception 'Only an SC Officer can write to every committee.' using errcode = '42501'; end if;
  if not v_global and (v_committee is null or not (public.is_active_member() and public.is_committee_admin())) then
    raise exception 'Only the chair or secretary can write to the committee.' using errcode = '42501';
  end if;
  if length(trim(p ->> 'title')) not between 3 and 160 or p ->> 'title' is null then raise exception 'Give it a headline of 3 to 160 letters.' using errcode = 'P0001'; end if;
  if length(trim(p ->> 'body')) not between 10 and 6000 or p ->> 'body' is null then raise exception 'Write a message of 10 to 6,000 letters.' using errcode = 'P0001'; end if;
  if v_global and p ->> 'audience' = 'committees' and cardinality(v_ids) = 0 then raise exception 'Choose at least one committee.' using errcode = 'P0001'; end if;
  if p ->> 'ask' = 'coming' and nullif(p ->> 'happens_at', '') is null then raise exception 'Say when it is, so people know if they can come.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'happens_at', '')::timestamptz < now() then raise exception 'That time has passed.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'reply_by', '')::date < current_date then raise exception 'The day to reply by has passed.' using errcode = 'P0001'; end if;

  insert into public.announcements (scope, committee_id, title, body, created_by, published_at, audience, committee_ids, ask, urgent, happens_at, link, reply_by)
  values (
    case when v_global then 'global' else 'committee' end, case when v_global then null else v_committee end, trim(p ->> 'title'), trim(p ->> 'body'), auth.uid(), now(),
    case when v_global then coalesce(p ->> 'audience', 'everyone') else 'everyone' end, case when v_global and p ->> 'audience' = 'committees' then v_ids else '{}' end,
    coalesce(p ->> 'ask', 'none'), coalesce((p ->> 'urgent')::boolean, false),
    nullif(p ->> 'happens_at', '')::timestamptz, nullif(p ->> 'link', ''), case when coalesce(p ->> 'ask', 'none') <> 'none' then nullif(p ->> 'reply_by', '')::date end
  ) returning * into a;

  with sent as (
    insert into public.announcement_recipients (announcement_id, profile_id, committee_id)
    select a.id, q.id, q.committee_id from public.profiles q
    where q.membership_status = 'active' and q.id <> auth.uid() and case
      when not v_global then q.committee_id = v_committee
      when a.audience = 'everyone' then true
      when a.audience = 'committees' then q.committee_id = any (v_ids)
      else q.role in ('chair', 'secretary') and q.committee_id is not null end
    returning profile_id
  ) select array_agg(profile_id) into v_people from sent;
  if v_people is null then raise exception 'Nobody has joined there yet, so there is no one to tell.' using errcode = 'P0001'; end if;
  v_emails := public.deliver_announcement(a.id, v_people, case when a.urgent then 'Urgent: ' else '' end || a.title, public.announcement_line(a));
  return jsonb_build_object('id', a.id, 'people', cardinality(v_people), 'emails', to_jsonb(v_emails));
end $function$

;
