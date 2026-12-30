-- Hours fill themselves. When someone is marked present at a meeting, an All Rep meeting, an
-- event, a visit or a team activity, SCOS writes the log for them. One log per person and
-- register, so a corrected register corrects the hours and nothing is counted twice.

alter table public.activities
  add column if not exists source_type text check (source_type in ('meeting', 'rep_meeting', 'event', 'visit', 'activity')),
  add column if not exists source_id uuid;
alter table public.activities add constraint activities_source_whole check ((source_type is null) = (source_id is null));
create unique index if not exists activities_one_per_register on public.activities (source_type, source_id, created_by) where source_type is not null;

-- What an event or visit counts as with IOU, and whether anyone has said who was there.
alter table public.events
  add column if not exists service_kind text check (char_length(service_kind) <= 80),
  add column if not exists register_done_at timestamptz,
  add column if not exists register_done_by uuid references public.profiles(id) on delete set null,
  add column if not exists register_asked integer not null default 0;
alter table public.outreach_visits
  add column if not exists service_kind text check (char_length(service_kind) <= 80),
  add column if not exists minutes integer check (minutes between 1 and 1440);

-- Who was on a visit or a team activity. Meetings and events have registers of their own.
create table if not exists public.service_people (
  source_type text not null check (source_type in ('visit', 'activity')),
  source_id uuid not null,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  committee_id uuid not null references public.committees(id) on delete cascade,
  added_by uuid references public.profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (source_type, source_id, profile_id)
);
create index if not exists service_people_person on public.service_people (profile_id);
create index if not exists service_people_committee on public.service_people (committee_id);
alter table public.service_people enable row level security;
create policy "committee reads who was there" on public.service_people for select to authenticated
  using (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()));
revoke all on public.service_people from anon, authenticated;
grant select on public.service_people to authenticated;

-- Someone removed hours SCOS wrote for them. They stay removed when the register changes.
create table if not exists public.hours_left_out (
  source_type text not null,
  source_id uuid not null,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  left_out_at timestamptz not null default now(),
  primary key (source_type, source_id, profile_id)
);
alter table public.hours_left_out enable row level security;
create policy "own left out hours" on public.hours_left_out for select to authenticated using (profile_id = (select auth.uid()));
revoke all on public.hours_left_out from anon, authenticated;
grant select on public.hours_left_out to authenticated;

-- A register is the evidence for a meeting. For anything else, one photo covers everyone who was there.
create or replace function public.log_has_evidence(p_log uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.activities a
    where a.id = p_log and (
      a.source_type in ('meeting', 'rep_meeting')
      or exists (
        select 1 from public.activities s
        where (s.id = a.id
            or (a.source_type is not null and s.source_type = a.source_type and s.source_id = a.source_id)
            or (a.source_type = 'activity' and s.id = a.source_id)
            or (s.source_type = 'activity' and s.source_id = a.id))
          and (exists (select 1 from public.activity_media m where m.activity_id = s.id)
            or exists (select 1 from public.documents d where d.entity_type = 'activity' and d.entity_id = s.id and d.deleted_at is null))
      )
    )
  )
$$;
revoke all on function public.log_has_evidence(uuid) from public, anon, authenticated;

-- The same answer for a list, for logs the caller may see.
create or replace function public.evidenced_logs(p_logs uuid[]) returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  select a.id from public.activities a
  where a.id = any (p_logs[1:2000]) and public.is_active_member()
    and (a.committee_id = public.current_user_committee_id() or a.created_by = auth.uid()
      or (public.is_sc_officer() and a.lifecycle_status in ('submitted_to_iou', 'iou_reviewed')))
    and public.log_has_evidence(a.id)
$$;
revoke all on function public.evidenced_logs(uuid[]) from public, anon;
grant execute on function public.evidenced_logs(uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION public.guard_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_admin boolean;
  v_from text;
  v_to text;
  v_edited boolean;
begin
  -- The seed, crons and migrations. People always have an id.
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  v_admin := public.can_admin_committee(coalesce(old.committee_id, new.committee_id)) and public.is_committee_admin();

  -- Hours written from a register follow the register, so only fill_hours() writes them.
  if current_setting('scos.filling', true) is distinct from 'yes' then
    if tg_op = 'INSERT' and (new.source_type is not null or new.source_id is not null) then
      raise exception 'Hours from a register are added by SCOS.';
    end if;
    if tg_op = 'UPDATE' and row (old.source_type, old.source_id) is distinct from row (new.source_type, new.source_id) then
      raise exception 'A log keeps the register it came from.';
    end if;
    if tg_op = 'UPDATE' and old.source_type is not null
      and row (old.title, old.date, old.category, old.description, old.duration_minutes, old.location, old.participation_type, old.expected_minutes)
      is distinct from row (new.title, new.date, new.category, new.description, new.duration_minutes, new.location, new.participation_type, new.expected_minutes) then
      raise exception 'These hours come from the register. Ask your chair or secretary to correct it there.';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.lifecycle_status not in ('draft', 'logged') or new.submitted_to_iou_at is not null or new.sent_without_evidence_reason is not null then
      raise exception 'A new log starts with the committee, not with IOU.';
    end if;
    if new.duration_minutes < 1 or new.duration_minutes > (case when new.category in ('IOU Insights article', 'Research paper or book') then 2160 else 1440 end) then
      raise exception 'One log covers a single day, so up to 24 hours. Writing for IOU can be up to 36.';
    end if;
    if new.date > current_date + 1 then
      raise exception 'Log it once it has happened.';
    end if;
    if public.semester_closed(new.committee_id, new.date) then
      raise exception 'That semester is closed, so nothing can be added to it.';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.lifecycle_status in ('submitted_to_iou', 'iou_reviewed') then
      raise exception 'This log is with IOU, so it cannot be removed.';
    end if;
    if public.semester_closed(old.committee_id, old.date) then
      raise exception 'That semester is closed, so its logs cannot be removed.';
    end if;
    return old;
  end if;

  v_from := old.lifecycle_status::text;
  v_to := new.lifecycle_status::text;
  v_edited := row (old.title, old.date, old.category, old.description, old.duration_minutes, old.location, old.participation_type, old.expected_minutes)
    is distinct from row (new.title, new.date, new.category, new.description, new.duration_minutes, new.location, new.participation_type, new.expected_minutes);

  if new.committee_id is distinct from old.committee_id or new.created_by is distinct from old.created_by then
    raise exception 'A log stays with the person and committee that wrote it.';
  end if;
  if v_edited and v_from in ('submitted_to_iou', 'iou_reviewed') then
    raise exception 'This log is with IOU. Take it back before changing it.';
  end if;
  if v_edited and (public.semester_closed(old.committee_id, old.date) or public.semester_closed(new.committee_id, new.date)) then
    raise exception 'That semester is closed, so its logs cannot be changed.';
  end if;

  if not v_admin and (
    (v_from <> v_to and not (v_from in ('draft', 'logged') and v_to in ('draft', 'logged')))
    or new.sent_without_evidence_reason is distinct from old.sent_without_evidence_reason
    or new.submitted_to_iou_at is distinct from old.submitted_to_iou_at
    or new.exported_at is distinct from old.exported_at
    or new.external_review_notes is distinct from old.external_review_notes
  ) then
    raise exception 'Only your chair or secretary moves a log on to IOU.';
  end if;

  if v_from <> v_to then
    if not (v_from || '>' || v_to) = any (array[
      'draft>logged', 'logged>draft', 'logged>exported', 'exported>logged',
      'logged>submitted_to_iou', 'exported>submitted_to_iou', 'submitted_to_iou>logged',
      'submitted_to_iou>iou_reviewed', 'iou_reviewed>submitted_to_iou'
    ]) then
      raise exception 'A log goes to IOU before it can be reviewed there.';
    end if;
    if v_to = 'iou_reviewed' and (new.created_by = auth.uid()
      or exists (select 1 from public.activity_participants p where p.activity_id = new.id and p.member_id = auth.uid())) then
      raise exception 'You can''t mark your own hours as reviewed. Ask your chair or secretary to do it.';
    end if;
    if v_to = 'submitted_to_iou' and v_from <> 'iou_reviewed' then
      new.sent_without_evidence_reason := nullif(trim(coalesce(new.sent_without_evidence_reason, '')), '');
      if not public.log_has_evidence(new.id) then
        if coalesce(length(new.sent_without_evidence_reason), 0) < 5 then
          raise exception 'IOU asks for evidence. Add a photo or file, or say why there is none.';
        end if;
      else
        new.sent_without_evidence_reason := null;
      end if;
      new.submitted_to_iou_at := now();
    elsif v_to = 'logged' then
      new.submitted_to_iou_at := null;
      new.sent_without_evidence_reason := null;
    end if;
  end if;
  return new;
end;
$function$;

-- Write, correct or take back the hours one register gives. With p_person, only theirs.
create or replace function public.fill_hours(p_type text, p_source uuid, p_person uuid default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  s record;
  r record;
  v_log uuid;
  v_stage text;
  v_was text := coalesce(current_setting('scos.filling', true), '');
begin
  -- What the register says about the day itself. No row means it gives no hours (yet).
  if p_type = 'meeting' then
    -- As long as it was planned for, or less if it closed early. Never more.
    -- Held before its planned day: the day it was held, from when check-in opened.
    select m.committee_id, m.title, (least(m.scheduled_at, m.closed_at) at time zone coalesce(m.timezone, 'UTC'))::date as day, 'Student Committee work' as kind,
      greatest(15, least(coalesce(extract(epoch from m.ends_at - m.scheduled_at) / 60, 120), ceil(extract(epoch from m.closed_at - case when m.closed_at > m.scheduled_at then m.scheduled_at else coalesce(m.opened_at, m.closed_at) end) / 900) * 15, 1440))::int as mins,
      coalesce(nullif(btrim(m.location), ''), 'Online') as place, nullif(btrim(m.location), '') is null as online,
      'Attended the meeting. Taken from the attendance register.' as words,
      m.status = 'completed' and not m.did_not_happen and m.closed_at is not null as counts, false as wait into s
    from public.meetings m where m.id = p_source;
  elsif p_type = 'rep_meeting' then
    select null::uuid as committee_id, m.title, (least(m.starts_at, m.closed_at) at time zone 'UTC')::date as day, 'Student Committee work' as kind,
      greatest(15, least(ceil(extract(epoch from m.closed_at - case when m.closed_at > m.starts_at then m.starts_at else coalesce(m.opened_at, m.closed_at) end) / 900) * 15, 180))::int as mins,
      'Online' as place, true as online, 'Attended the All Rep meeting. Taken from check-in.' as words,
      m.closed_at is not null as counts, m.closed_at is null as wait into s
    from public.rep_meetings m where m.id = p_source;
  elsif p_type = 'event' then
    select e.committee_id, e.title, (e.starts_at at time zone coalesce(e.timezone, 'UTC'))::date as day, coalesce(e.service_kind, 'Other on-ground event') as kind,
      least(round(e.hours_suggest * 60), 1440)::int as mins,
      coalesce(nullif(btrim(e.location), ''), 'Online') as place, nullif(btrim(e.location), '') is null as online,
      'Took part in the event. Taken from the list of who was there.' as words,
      coalesce(e.hours_suggest, 0) > 0 and e.status::text <> 'cancelled' and e.starts_at <= now() as counts, false as wait into s
    from public.events e where e.id = p_source;
  elsif p_type = 'visit' then
    select v.committee_id, v.title, v.visited_on as day, coalesce(v.service_kind, 'Other on-ground event') as kind, v.minutes as mins,
      coalesce(nullif(btrim(v.place), ''), 'On the visit') as place, false as online, 'Took part in the visit. Taken from the list of who was there.' as words,
      coalesce(v.minutes, 0) > 0 as counts, false as wait into s
    from public.outreach_visits v where v.id = p_source;
  elsif p_type = 'activity' then
    select a.committee_id, a.title, a.date as day, a.category as kind, a.duration_minutes as mins,
      a.location as place, a.participation_type = 'virtual' as online, a.description as words,
      a.source_type is null as counts, false as wait into s
    from public.activities a where a.id = p_source;
  else
    raise exception 'Unknown register.';
  end if;
  -- An All Rep meeting whose check-in was opened again: leave the hours until it closes.
  if found and s.wait then return; end if;

  perform set_config('scos.filling', 'yes', true);

  -- Taken back: no longer on the register, or the register gives no hours. Logs already sent stay.
  delete from public.activities a
  where a.source_type = p_type and a.source_id = p_source and (p_person is null or a.created_by = p_person)
    and a.lifecycle_status in ('draft', 'logged')
    and not public.semester_closed(a.committee_id, a.date)
    and (s.title is null or not coalesce(s.counts, false) or not public.on_register(p_type, p_source, a.created_by));

  if s.title is not null and s.counts then
    for r in
      select p.id, p.committee_id from public.profiles p
      where (p_person is null or p.id = p_person)
        and p.membership_status = 'active' and p.platform_role = 'member' and p.committee_id is not null
        and (s.committee_id is null or p.committee_id = s.committee_id)
        and public.on_register(p_type, p_source, p.id)
        and not public.semester_closed(p.committee_id, s.day)
        and not exists (select 1 from public.hours_left_out x where x.source_type = p_type and x.source_id = p_source and x.profile_id = p.id)
    loop
      select a.id, a.lifecycle_status::text into v_log, v_stage from public.activities a
      where a.source_type = p_type and a.source_id = p_source and a.created_by = r.id;
      if found then
        if v_stage in ('draft', 'logged') then
          -- Shrinking: the claim goes first, so it is never longer than the log.
          update public.activity_participants set claimed_minutes = s.mins, submitted_minutes = s.mins
            where activity_id = v_log and member_id = r.id and claimed_minutes > s.mins;
          update public.activities set title = left(s.title, 200), date = s.day, category = s.kind, duration_minutes = s.mins, expected_minutes = s.mins, location = left(s.place, 300)
            where id = v_log and row (title, date, category, duration_minutes, location) is distinct from row (left(s.title, 200), s.day, s.kind, s.mins, left(s.place, 300));
          update public.activity_participants set claimed_minutes = s.mins, submitted_minutes = s.mins
            where activity_id = v_log and member_id = r.id and claimed_minutes <> s.mins;
        end if;
      -- They already wrote this one themselves.
      elsif not exists (select 1 from public.activities a where a.created_by = r.id and a.source_type is null and a.date = s.day and a.category = s.kind) then
        insert into public.activities (committee_id, title, date, category, description, duration_minutes, expected_minutes, location, participation_type, created_by, status, lifecycle_status, source_type, source_id)
        values (r.committee_id, left(s.title, 200), s.day, s.kind, s.words, s.mins, s.mins, left(s.place, 300),
          (case when s.online then 'virtual' else 'on_ground' end)::public.activity_participation_type, r.id, 'pending', 'logged', p_type, p_source)
        on conflict do nothing returning id into v_log;
        if v_log is not null then
          insert into public.activity_participants (activity_id, member_id, submitted_minutes, claimed_minutes, approved_minutes) values (v_log, r.id, s.mins, s.mins, 0);
        end if;
      end if;
    end loop;
  end if;
  perform set_config('scos.filling', v_was, true);
end $$;
revoke all on function public.fill_hours(text, uuid, uuid) from public, anon, authenticated;

create or replace function public.on_register(p_type text, p_source uuid, p_person uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select case p_type
    when 'meeting' then exists (select 1 from public.attendance a where a.meeting_id = p_source and a.member_id = p_person and a.status = 'present')
    when 'rep_meeting' then exists (select 1 from public.rep_attendance a where a.meeting_id = p_source and a.profile_id = p_person)
    when 'event' then exists (select 1 from public.event_attendance a where a.event_id = p_source and a.profile_id = p_person and a.attended)
    else exists (select 1 from public.service_people a where a.source_type = p_type and a.source_id = p_source and a.profile_id = p_person)
  end
$$;
revoke all on function public.on_register(text, uuid, uuid) from public, anon, authenticated;

-- Every register keeps its hours up to date.
create or replace function public.fill_hours_from_register() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_table_name = 'attendance' then
    perform public.fill_hours('meeting', coalesce(new.meeting_id, old.meeting_id), coalesce(new.member_id, old.member_id));
  elsif tg_table_name = 'rep_attendance' then
    perform public.fill_hours('rep_meeting', coalesce(new.meeting_id, old.meeting_id), coalesce(new.profile_id, old.profile_id));
  elsif tg_table_name = 'event_attendance' then
    perform public.fill_hours('event', coalesce(new.event_id, old.event_id), coalesce(new.profile_id, old.profile_id));
  elsif tg_table_name = 'service_people' then
    perform public.fill_hours(coalesce(new.source_type, old.source_type), coalesce(new.source_id, old.source_id), coalesce(new.profile_id, old.profile_id));
  end if;
  return null;
end $$;
create trigger trg_fill_hours after insert or update or delete on public.attendance for each row execute function public.fill_hours_from_register();
create trigger trg_fill_hours after insert or delete on public.rep_attendance for each row execute function public.fill_hours_from_register();
create trigger trg_fill_hours after insert or update or delete on public.event_attendance for each row execute function public.fill_hours_from_register();
create trigger trg_fill_hours after insert or delete on public.service_people for each row execute function public.fill_hours_from_register();

create or replace function public.fill_hours_from_source() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then
    if tg_argv[0] in ('visit', 'activity') then
      delete from public.service_people where source_type = tg_argv[0] and source_id = old.id;
    end if;
    perform public.fill_hours(tg_argv[0], old.id);
  else
    perform public.fill_hours(tg_argv[0], new.id);
  end if;
  return null;
end $$;
create trigger trg_fill_hours after update of status, closed_at on public.meetings for each row
  when (new.status is distinct from old.status or new.closed_at is distinct from old.closed_at) execute function public.fill_hours_from_source('meeting');
create trigger trg_fill_hours after update of closed_at on public.rep_meetings for each row
  when (new.closed_at is distinct from old.closed_at) execute function public.fill_hours_from_source('rep_meeting');
create trigger trg_fill_hours after update on public.events for each row
  when (row (new.title, new.status, new.starts_at, new.hours_suggest, new.service_kind, new.location) is distinct from row (old.title, old.status, old.starts_at, old.hours_suggest, old.service_kind, old.location))
  execute function public.fill_hours_from_source('event');
create trigger trg_fill_hours_gone after delete on public.events for each row execute function public.fill_hours_from_source('event');
create trigger trg_fill_hours after update on public.outreach_visits for each row execute function public.fill_hours_from_source('visit');
create trigger trg_fill_hours_gone after delete on public.outreach_visits for each row execute function public.fill_hours_from_source('visit');
create trigger trg_fill_hours after update of title, date, category, duration_minutes, location on public.activities for each row
  when (new.source_type is null) execute function public.fill_hours_from_source('activity');
create trigger trg_fill_hours_gone after delete on public.activities for each row
  when (old.source_type is null) execute function public.fill_hours_from_source('activity');

-- Hours someone removes themselves are not written again.
create or replace function public.remember_left_out() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null and current_setting('scos.filling', true) is distinct from 'yes' then
    insert into public.hours_left_out (source_type, source_id, profile_id)
      select old.source_type, old.source_id, old.created_by where exists (select 1 from public.profiles where id = old.created_by)
      on conflict do nothing;
  end if;
  return null;
end $$;
create trigger trg_remember_left_out after delete on public.activities for each row when (old.source_type is not null) execute function public.remember_left_out();
revoke all on function public.fill_hours_from_register(), public.fill_hours_from_source(), public.remember_left_out() from public, anon, authenticated;

-- Say who was on a visit or team activity. The list given is the whole list.
create or replace function public.set_who_was_there(p_type text, p_source uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_committee uuid; v_author uuid; v_day date;
begin
  if p_type = 'visit' then
    select committee_id, created_by, visited_on into v_committee, v_author, v_day from public.outreach_visits where id = p_source for update;
  elsif p_type = 'activity' then
    select committee_id, created_by, date into v_committee, v_author, v_day from public.activities where id = p_source and source_type is null for update;
  end if;
  if v_committee is null or v_committee <> public.current_user_committee_id() or not public.is_active_member() then
    raise exception 'That record is not in your committee.' using errcode = 'P0001';
  end if;
  if not (v_author = auth.uid() or public.is_committee_admin() or (p_type = 'visit' and public.is_outreach_lead())) then
    raise exception 'Only whoever wrote this, or your chair or secretary, can say who was there.' using errcode = 'P0001';
  end if;
  if public.semester_closed(v_committee, v_day) then
    raise exception 'That semester is closed, so nobody can be added to it.' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(coalesce(p_people, '{}')) x where not public.is_committee_member(x, v_committee)) then
    raise exception 'Only active members of your committee can be added.' using errcode = 'P0001';
  end if;
  delete from public.service_people where source_type = p_type and source_id = p_source and profile_id <> all (coalesce(p_people, '{}'));
  insert into public.service_people (source_type, source_id, profile_id, committee_id, added_by)
    select distinct p_type, p_source, x, v_committee, auth.uid() from unnest(coalesce(p_people, '{}')) x
    -- The author's own log is the activity itself.
    where not (p_type = 'activity' and x = v_author)
    on conflict do nothing;
end $$;
revoke all on function public.set_who_was_there(text, uuid, uuid[]) from public, anon;
grant execute on function public.set_who_was_there(text, uuid, uuid[]) to authenticated;

-- An event's register, saved in one go. An empty list is an answer too: nobody came.
create or replace function public.save_event_register(p_event uuid, p_people uuid[], p_kind text, p_hours numeric) returns void
language plpgsql security definer set search_path to 'public' as $$
declare e public.events;
begin
  select * into e from public.events where id = p_event for update;
  if not found or not public.is_active_member() or not (public.is_sc_officer() or (e.committee_id = public.current_user_committee_id() and public.is_committee_admin())) then
    raise exception 'Only the people running this event can say who was there.' using errcode = 'P0001';
  end if;
  if e.status::text = 'cancelled' then raise exception 'This event was cancelled.' using errcode = 'P0001'; end if;
  if e.starts_at > now() then raise exception 'Say who was there once it has started.' using errcode = 'P0001'; end if;
  if coalesce(p_hours, 0) < 0 or coalesce(p_hours, 0) > 24 then raise exception 'One event gives up to 24 hours.' using errcode = 'P0001'; end if;
  if e.committee_id is not null and public.semester_closed(e.committee_id, e.starts_at::date) then
    raise exception 'That semester is closed, so its events cannot be changed.' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(coalesce(p_people, '{}')) x left join public.profiles p on p.id = x
    where p.id is null or p.membership_status <> 'active' or (e.committee_id is not null and p.committee_id is distinct from e.committee_id)) then
    raise exception 'Only active members can be marked.' using errcode = 'P0001';
  end if;
  update public.events set service_kind = nullif(btrim(p_kind), ''), hours_suggest = nullif(p_hours, 0), register_done_at = now(), register_done_by = auth.uid() where id = p_event;
  update public.event_attendance set attended = false, marked_by = auth.uid(), marked_at = now() where event_id = p_event and attended and profile_id <> all (coalesce(p_people, '{}'));
  insert into public.event_attendance (event_id, profile_id, attended, marked_by, marked_at)
    select distinct p_event, x, true, auth.uid(), now() from unnest(coalesce(p_people, '{}')) x
    on conflict (event_id, profile_id) do update set attended = true, marked_by = excluded.marked_by, marked_at = excluded.marked_at where not public.event_attendance.attended;
end $$;
revoke all on function public.save_event_register(uuid, uuid[], text, numeric) from public, anon;
grant execute on function public.save_event_register(uuid, uuid[], text, numeric) to authenticated;

-- One note a day about hours SCOS added, claimed before it is sent so nobody is told twice.
create table if not exists public.hours_told (activity_id uuid primary key references public.activities(id) on delete cascade, told_at timestamptz not null default now());
alter table public.hours_told enable row level security;
revoke all on public.hours_told from anon, authenticated;
create or replace function public.claim_added_hours() returns table (member_id uuid, committee_id uuid, title text, minutes integer, needs_photo boolean)
language sql security definer set search_path to 'public' as $$
  with fresh as (
    insert into public.hours_told (activity_id)
      select a.id from public.activities a where a.source_type is not null and a.created_at > now() - interval '7 days'
      on conflict do nothing returning activity_id
  )
  select a.created_by, a.committee_id, a.title, a.duration_minutes, not public.log_has_evidence(a.id)
  from fresh f join public.activities a on a.id = f.activity_id join public.profiles p on p.id = a.created_by and p.membership_status = 'active'
$$;
revoke all on function public.claim_added_hours() from public, anon, authenticated;
grant execute on function public.claim_added_hours() to service_role;

-- Events that are over with nobody marked: asked after one, three and seven days.
create or replace function public.claim_unmarked_events() returns table (event_id uuid, committee_id uuid, title text)
language sql security definer set search_path to 'public' as $$
  update public.events e set register_asked = register_asked + 1
  where e.published and e.committee_id is not null and e.status::text <> 'cancelled' and e.register_done_at is null
    and e.starts_at > now() - interval '30 days' and e.register_asked < 3
    and e.starts_at < now() - (array[interval '12 hours', interval '3 days', interval '7 days'])[e.register_asked + 1]
  returning e.id, e.committee_id, e.title
$$;
revoke all on function public.claim_unmarked_events() from public, anon, authenticated;
grant execute on function public.claim_unmarked_events() to service_role;
