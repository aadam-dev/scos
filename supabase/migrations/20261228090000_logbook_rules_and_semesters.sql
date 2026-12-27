-- The logbook's rules, held by the database, and the semester's open and close.
--
-- Before this, a member could mark their own log as reviewed by IOU, or raise its hours
-- afterwards, by calling the database directly. Certificates rest on those hours.

alter table public.activities add column if not exists sent_without_evidence_reason text;
comment on column public.activities.sent_without_evidence_reason is 'Why the committee sent this log to IOU with no photo or file.';

-- ── Closed semesters ─────────────────────────────────────────────────────────

create table if not exists public.committee_semesters (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  note text,
  closed_by uuid references public.profiles (id) on delete set null,
  closed_at timestamptz not null default now(),
  reopened_by uuid references public.profiles (id) on delete set null,
  reopened_at timestamptz,
  reopen_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on > starts_on)
);
create unique index if not exists committee_semesters_closed_once on public.committee_semesters (committee_id, starts_on) where reopened_at is null;
create index if not exists committee_semesters_committee_idx on public.committee_semesters (committee_id, ends_on desc);

alter table public.committee_semesters enable row level security;
revoke all on public.committee_semesters from anon, authenticated;
grant select on public.committee_semesters to authenticated;
grant all on public.committee_semesters to service_role;
drop policy if exists "semesters read" on public.committee_semesters;
create policy "semesters read" on public.committee_semesters for select to authenticated
using (
  (select public.is_sc_officer())
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()))
);

drop trigger if exists trg_audit_committee_semesters on public.committee_semesters;
create trigger trg_audit_committee_semesters after insert or update or delete on public.committee_semesters
for each row execute function public.audit_row_change();

create or replace function public.semester_closed(p_committee uuid, p_on date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.committee_semesters s
    where s.committee_id = p_committee and s.reopened_at is null and p_on between s.starts_on and s.ends_on
  )
$$;
revoke all on function public.semester_closed(uuid, date) from public, anon;
grant execute on function public.semester_closed(uuid, date) to authenticated, service_role;

-- ── Logs ─────────────────────────────────────────────────────────────────────

create or replace function public.guard_activity()
returns trigger language plpgsql security definer set search_path = public as $$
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

  if tg_op = 'INSERT' then
    if new.lifecycle_status not in ('draft', 'logged') or new.submitted_to_iou_at is not null or new.sent_without_evidence_reason is not null then
      raise exception 'A new log starts with the committee, not with IOU.';
    end if;
    if new.duration_minutes < 1 or new.duration_minutes > 1440 then
      raise exception 'One log covers a single day, so up to 24 hours.';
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
    if v_to = 'submitted_to_iou' and v_from <> 'iou_reviewed' then
      new.sent_without_evidence_reason := nullif(trim(coalesce(new.sent_without_evidence_reason, '')), '');
      if not exists (select 1 from public.activity_media m where m.activity_id = new.id)
        and not exists (select 1 from public.documents d where d.entity_type = 'activity' and d.entity_id = new.id and d.deleted_at is null) then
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
$$;
revoke all on function public.guard_activity() from public, anon, authenticated;
drop trigger if exists trg_guard_activity on public.activities;
create trigger trg_guard_activity before insert or update or delete on public.activities
for each row execute function public.guard_activity();

-- A member may take back a log of their own that has not gone anywhere yet.
drop policy if exists "members remove own unsent activities" on public.activities;
create policy "members remove own unsent activities" on public.activities for delete to authenticated
using (
  created_by = (select auth.uid())
  and committee_id = (select public.current_user_committee_id())
  and lifecycle_status in ('draft', 'logged')
);

create or replace function public.guard_activity_hours()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a record;
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  select x.committee_id, x.date, x.lifecycle_status::text as stage, x.duration_minutes into a
  from public.activities x where x.id = coalesce(new.activity_id, old.activity_id);
  -- The log itself is being removed, and its own rule has already allowed that.
  if not found then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' then
    if new.activity_id is distinct from old.activity_id or new.member_id is distinct from old.member_id then
      raise exception 'Hours stay with the person and log they were written for.';
    end if;
    if new.claimed_minutes is not distinct from old.claimed_minutes and new.submitted_minutes is not distinct from old.submitted_minutes then
      return new;
    end if;
  end if;
  if a.stage in ('submitted_to_iou', 'iou_reviewed') then
    raise exception 'This log is with IOU. Take it back before changing its hours.';
  end if;
  if public.semester_closed(a.committee_id, a.date) then
    raise exception 'That semester is closed, so its hours cannot be changed.';
  end if;
  if tg_op <> 'DELETE' and (new.claimed_minutes < 0 or new.claimed_minutes > a.duration_minutes) then
    raise exception 'Nobody can claim longer than the activity took.';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function public.guard_activity_hours() from public, anon, authenticated;
drop trigger if exists trg_guard_activity_hours on public.activity_participants;
create trigger trg_guard_activity_hours before insert or update or delete on public.activity_participants
for each row execute function public.guard_activity_hours();

create or replace function public.guard_closed_attendance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and exists (
    select 1 from public.meetings m
    where m.id = coalesce(new.meeting_id, old.meeting_id) and public.semester_closed(m.committee_id, m.scheduled_at::date)
  ) then
    raise exception 'That semester is closed, so its attendance cannot be changed.';
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function public.guard_closed_attendance() from public, anon, authenticated;
drop trigger if exists trg_guard_closed_attendance on public.attendance;
create trigger trg_guard_closed_attendance before insert or update or delete on public.attendance
for each row execute function public.guard_closed_attendance();

-- ── Evidence as documents ────────────────────────────────────────────────────

alter table public.documents drop constraint if exists documents_access_check;
alter table public.documents add constraint documents_access_check check (access in ('participants', 'committee', 'officers', 'admins'));
alter table public.documents drop constraint if exists documents_entity_type_check;
alter table public.documents add constraint documents_entity_type_check check (entity_type in (
  'awareness_entry', 'awareness_report', 'awareness_programme', 'meeting', 'event', 'activity', 'finance_entry', 'committee', 'programme'));

create or replace function public.guard_activity_document()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a record;
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and (new.entity_type is distinct from old.entity_type or new.entity_id is distinct from old.entity_id)
    and 'activity' in (new.entity_type, old.entity_type) then
    raise exception 'Evidence stays with the log it was added to.';
  end if;
  if new.entity_type <> 'activity' then
    return new;
  end if;
  select x.id, x.committee_id, x.created_by, x.date, x.lifecycle_status::text as stage into a from public.activities x where x.id = new.entity_id;
  if not found or a.committee_id is distinct from new.committee_id
    or not (
      a.created_by = auth.uid()
      or exists (select 1 from public.activity_participants p where p.activity_id = a.id and p.member_id = auth.uid())
      or (public.is_committee_admin() and a.committee_id = public.current_user_committee_id())
    ) then
    raise exception 'You can only add evidence to a log you are part of.' using errcode = 'insufficient_privilege';
  end if;
  if new.shows_people and not new.consent_confirmed then
    raise exception 'Ask the people in the photo first, then add it.';
  end if;
  if tg_op = 'UPDATE' and new.deleted_at is not null and old.deleted_at is null and a.stage in ('submitted_to_iou', 'iou_reviewed') then
    raise exception 'IOU has this evidence, so it stays with the log.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_activity_document() from public, anon, authenticated;
drop trigger if exists trg_activity_document on public.documents;
create trigger trg_activity_document before insert or update on public.documents
for each row execute function public.guard_activity_document();

-- A document's file is fetched with full rights once its row can be read, so a row may only ever
-- point at the file it was made for. Otherwise someone could write a row naming another person's file.
create or replace function public.guard_document_file()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.storage_bucket <> 'documents'
      or new.storage_ref not like coalesce(new.committee_id::text, 'global') || '/%/' || new.id::text || '.%'
      or new.storage_ref like '%..%' then
      raise exception 'That file does not belong to this record.' using errcode = 'insufficient_privilege';
    end if;
  elsif row (new.id, new.storage_backend, new.storage_bucket, new.storage_ref, new.sha256, new.owner_id, new.committee_id, new.entity_type)
    is distinct from row (old.id, old.storage_backend, old.storage_bucket, old.storage_ref, old.sha256, old.owner_id, old.committee_id, old.entity_type) then
    raise exception 'A file cannot be swapped once it is recorded.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_document_file() from public, anon, authenticated;
drop trigger if exists trg_document_file on public.documents;
create trigger trg_document_file before insert or update on public.documents
for each row execute function public.guard_document_file();

create or replace function public.can_read_document(d public.documents)
returns boolean language plpgsql stable security definer set search_path = public set row_security = off as $$
declare
  e record;
begin
  if d.deleted_at is not null then
    return false;
  end if;
  if d.owner_id = auth.uid() then
    return true;
  end if;
  if d.access = 'admins' then
    return public.can_admin_committee(d.committee_id);
  end if;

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

  if d.entity_type in ('awareness_programme', 'programme') then
    return public.is_sc_officer();
  end if;

  if d.entity_type = 'meeting' then
    if d.entity_id is null or not public.can_read_meeting(d.entity_id) then
      return false;
    end if;
    if public.can_manage_meeting(d.entity_id) or public.is_sc_officer() then
      return true;
    end if;
    if d.access = 'officers' then
      return false;
    end if;
    if d.access = 'participants' then
      return public.is_meeting_participant(d.entity_id);
    end if;
    return public.is_active_member();
  end if;

  if d.entity_type = 'finance_entry' then
    return public.is_sc_officer()
      or (d.committee_id = public.current_user_committee_id()
          and public.is_active_member()
          and (public.is_committee_admin() or public.is_committee_treasurer()));
  end if;

  if d.access = 'officers' then
    return public.is_sc_officer();
  end if;
  return public.is_sc_officer()
    or (d.committee_id is not null and d.committee_id = public.current_user_committee_id() and public.is_active_member());
end;
$$;

-- ── Opening and closing a semester ───────────────────────────────────────────

-- Dates move only through the functions below, so a closed semester cannot be slid out from under its records.
create or replace function public.guard_semester_dates()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null
    and (new.semester_start is distinct from old.semester_start or new.semester_end is distinct from old.semester_end)
    and coalesce(current_setting('scos.semester', true), '') <> 'on' then
    raise exception 'Semester dates are changed on the Semester page.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_semester_dates() from public, anon, authenticated;
drop trigger if exists trg_guard_semester_dates on public.committees;
create trigger trg_guard_semester_dates before update on public.committees
for each row execute function public.guard_semester_dates();

create or replace function public.semester_name(p_from date, p_to date)
returns text language sql immutable set search_path = public as $$
  select case when extract(year from p_from) = extract(year from p_to)
    then to_char(p_from, 'FMMonth') || ' to ' || to_char(p_to, 'FMMonth YYYY')
    else to_char(p_from, 'FMMonth YYYY') || ' to ' || to_char(p_to, 'FMMonth YYYY') end
$$;

create or replace function public.close_semester(p_committee uuid, p_note text default null)
returns public.committee_semesters language plpgsql security definer set search_path = public as $$
declare
  c public.committees;
  s public.committee_semesters;
begin
  if auth.uid() is null or not public.is_active_member() or not public.can_admin_committee(p_committee) then
    raise exception 'Only the chair, the secretary or an officer can close a semester.';
  end if;
  select * into c from public.committees where id = p_committee for update;
  if not found then raise exception 'That committee was not found.'; end if;
  if current_date < c.semester_start then
    raise exception 'This semester has not started yet.';
  end if;
  if exists (select 1 from public.committee_semesters x where x.committee_id = c.id and x.reopened_at is null and x.starts_on <= c.semester_end and x.ends_on >= c.semester_start) then
    raise exception 'This semester is already closed.';
  end if;
  insert into public.committee_semesters (committee_id, name, starts_on, ends_on, note, closed_by)
  values (c.id, public.semester_name(c.semester_start, c.semester_end), c.semester_start, c.semester_end, nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning * into s;
  return s;
end;
$$;

create or replace function public.set_semester(p_committee uuid, p_start date, p_end date)
returns public.committees language plpgsql security definer set search_path = public as $$
declare
  c public.committees;
  v_closed boolean;
begin
  if auth.uid() is null or not public.is_active_member() or not public.can_admin_committee(p_committee) then
    raise exception 'Only the chair, the secretary or an officer can start a semester.';
  end if;
  if p_start is null or p_end is null or p_end <= p_start then
    raise exception 'The last day must come after the first.';
  end if;
  if p_end - p_start > 300 then
    raise exception 'A semester is at most 300 days.';
  end if;
  select * into c from public.committees where id = p_committee for update;
  if not found then raise exception 'That committee was not found.'; end if;
  v_closed := public.semester_closed(c.id, c.semester_end);
  if not v_closed and not public.is_sc_officer() then
    raise exception 'Close the semester that is running first. An officer can correct its dates.';
  end if;
  if exists (select 1 from public.committee_semesters x where x.committee_id = c.id and x.reopened_at is null and x.starts_on <= p_end and x.ends_on >= p_start) then
    raise exception 'Those dates run into a semester that is closed.';
  end if;
  perform set_config('scos.semester', 'on', true);
  update public.committees set semester_start = p_start, semester_end = p_end where id = c.id returning * into c;
  perform set_config('scos.semester', '', true);
  return c;
end;
$$;

create or replace function public.reopen_semester(p_semester uuid, p_reason text)
returns public.committee_semesters language plpgsql security definer set search_path = public as $$
declare
  s public.committee_semesters;
begin
  if auth.uid() is null or not public.is_sc_officer() then
    raise exception 'Only an officer can reopen a closed semester.';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Say why it is being reopened.';
  end if;
  update public.committee_semesters set reopened_at = now(), reopened_by = auth.uid(), reopen_reason = trim(p_reason), updated_at = now()
  where id = p_semester and reopened_at is null returning * into s;
  if not found then raise exception 'That semester is not closed.'; end if;
  return s;
end;
$$;

revoke all on function public.close_semester(uuid, text), public.set_semester(uuid, date, date), public.reopen_semester(uuid, text) from public, anon;
grant execute on function public.close_semester(uuid, text), public.set_semester(uuid, date, date), public.reopen_semester(uuid, text) to authenticated;

-- One committee's semester, person by person, for its record and for the officers.
create or replace function public.semester_record(p_committee uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not public.is_active_member() or not public.can_admin_committee(p_committee) then
    raise exception 'Only the chair, the secretary or an officer can see the semester record.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Choose a period of up to 400 days.';
  end if;
  with work as (
    select a.id, a.title, a.date, a.location, a.category, a.lifecycle_status::text as stage, a.sent_without_evidence_reason,
      (exists (select 1 from public.activity_media m where m.activity_id = a.id)
        or exists (select 1 from public.documents d where d.entity_type = 'activity' and d.entity_id = a.id and d.deleted_at is null)) as evidenced
    from public.activities a where a.committee_id = p_committee and a.date between p_from and p_to
  ),
  claims as (
    select ap.member_id, w.id as activity_id, w.stage, w.category, ap.claimed_minutes as minutes from public.activity_participants ap join work w on w.id = ap.activity_id
  ),
  seen as (
    select t.member_id, t.status::text as status from public.attendance t join public.meetings m on m.id = t.meeting_id
    where m.committee_id = p_committee and m.scheduled_at::date between p_from and p_to
  ),
  -- Everyone with a record in the period, and everyone active now.
  who as (
    select p.id, p.full_name from public.profiles p
    where (p.committee_id = p_committee and p.membership_status = 'active' and p.platform_role is distinct from 'officer')
      or p.id in (select member_id from claims union select member_id from seen where status = 'present')
  )
  select jsonb_build_object(
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'name', w.full_name,
        'claimed', coalesce((select sum(c.minutes) from claims c where c.member_id = w.id), 0),
        'reviewed', coalesce((select sum(c.minutes) from claims c where c.member_id = w.id and c.stage = 'iou_reviewed'), 0),
        'present', (select count(*) from seen s where s.member_id = w.id and s.status = 'present'),
        'expected', (select count(*) from seen s where s.member_id = w.id and s.status <> 'excused')
      ) order by w.full_name) from who w), '[]'::jsonb),
    'claimed', coalesce((select sum(minutes) from claims), 0),
    'reviewed', coalesce((select sum(minutes) from claims where stage = 'iou_reviewed'), 0),
    'sent', coalesce((select sum(minutes) from claims where stage = 'submitted_to_iou'), 0),
    'unsent_logs', (select count(*) from work where stage in ('draft', 'logged', 'exported')),
    'logs', (select count(*) from work),
    'logs_with_evidence', (select count(*) from work where evidenced),
    'meetings', (select count(*) from public.meetings m where m.committee_id = p_committee and m.status = 'completed' and m.scheduled_at::date between p_from and p_to),
    'minutes_missing', (select count(*) from public.meetings m where m.committee_id = p_committee and m.status = 'completed' and m.scheduled_at::date between p_from and p_to
      and not exists (select 1 from public.meeting_minutes mm where mm.meeting_id = m.id and mm.status = 'published')),
    'kinds', coalesce((select jsonb_agg(jsonb_build_object('label', k.category, 'minutes', k.minutes) order by k.minutes desc)
      from (select category, sum(minutes) as minutes from claims group by category) k), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('date', w.date, 'title', w.title, 'who', p.full_name, 'category', w.category, 'place', w.location,
        'minutes', c.minutes, 'stage', w.stage, 'evidence', w.evidenced, 'reason', w.sent_without_evidence_reason) order by w.date, w.title, p.full_name)
      from claims c join work w on w.id = c.activity_id join public.profiles p on p.id = c.member_id), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.semester_record(uuid, date, date) from public, anon;
grant execute on function public.semester_record(uuid, date, date) to authenticated;
