-- Meetings M4: minutes sign-off, decision register, attendance register, meeting documents.
--
-- Also fixes two older defects in the minutes policies:
--   * members could read draft minutes (the read policy never checked publication);
--   * "meeting minutes admin write" checked is_committee_admin() but not the meeting's
--     committee, so an admin of one committee could write another committee's minutes.

-- ======================================================================
-- Minutes: draft -> submitted -> (returned -> submitted)* -> published
-- ======================================================================
alter table public.meeting_minutes
  add column if not exists status text not null default 'draft'
    check (status in ('draft', 'submitted', 'returned', 'published')),
  add column if not exists prepared_by uuid references public.profiles(id) on delete set null,
  add column if not exists submitted_at timestamptz,
  add column if not exists approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists return_note text check (return_note is null or char_length(return_note) <= 1000),
  add column if not exists version integer not null default 1;

-- Minutes published before sign-off existed stay published; they have no approver.
update public.meeting_minutes set status = 'published' where published_at is not null and status = 'draft';
update public.meeting_minutes set prepared_by = created_by where prepared_by is null;

-- Who may review (read submitted minutes, sign off or return them):
-- the meeting's chair, the committee chair, the vice chair, or an IOU officer.
create or replace function public.can_review_minutes(p_meeting uuid)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select exists (
    select 1 from public.meetings m
    where m.id = p_meeting
      and (
        public.is_sc_officer()
        or (
          m.committee_id = public.current_user_committee_id()
          and (
            m.chair_id = auth.uid()
            or exists (
              select 1 from public.profiles me
              where me.id = auth.uid()
                and me.committee_id = m.committee_id
                and (me.role = 'chair' or me.position = 'vice_chair')
            )
          )
        )
      )
  )
$$;

-- Who may sign off: never the person who prepared them. The meeting's chair or the
-- committee chair signs off; when a chair prepared them, the vice chair or an officer does.
create or replace function public.can_sign_off_minutes(p_meeting uuid, p_preparer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  with m as (select * from public.meetings where id = p_meeting),
  me as (select * from public.profiles where id = auth.uid()),
  preparer_is_chair as (
    select exists (
      select 1 from m
      where m.chair_id = p_preparer
         or exists (select 1 from public.profiles p where p.id = p_preparer and p.role = 'chair' and p.committee_id = m.committee_id)
    ) as yes
  )
  select auth.uid() is not null
    and auth.uid() is distinct from p_preparer
    and exists (select 1 from m)
    and (
      (
        exists (select 1 from m, me where me.committee_id = m.committee_id)
        and (
          exists (select 1 from m where m.chair_id = auth.uid())
          or exists (select 1 from m, me where me.role = 'chair' and me.committee_id = m.committee_id)
          or ((select yes from preparer_is_chair)
              and exists (select 1 from m, me where me.position = 'vice_chair' and me.committee_id = m.committee_id))
        )
      )
      or ((select yes from preparer_is_chair) and public.is_sc_officer())
    )
$$;

create or replace function public.guard_minutes_workflow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  content_changed boolean;
begin
  if actor is null then
    return new; -- migrations and the server's own maintenance
  end if;

  if tg_op = 'INSERT' then
    new.status := 'draft';
    new.prepared_by := actor;
    new.published_at := null;
    new.submitted_at := null;
    new.approved_by := null;
    new.approved_at := null;
    new.return_note := null;
    new.version := 1;
    return new;
  end if;

  content_changed := new.structured_minutes is distinct from old.structured_minutes
    or new.summary is distinct from old.summary
    or new.decisions is distinct from old.decisions
    or new.action_items is distinct from old.action_items
    or new.attendees_present is distinct from old.attendees_present;

  if content_changed then
    if old.status not in ('draft', 'returned') then
      raise exception 'These minutes are % and can no longer be edited', old.status using errcode = 'check_violation';
    end if;
    if not public.can_manage_meeting(new.meeting_id) then
      raise exception 'Only the meeting''s organisers can edit the minutes' using errcode = 'insufficient_privilege';
    end if;
  end if;

  -- Sign-off columns only change with the status.
  new.prepared_by := old.prepared_by;
  new.submitted_at := old.submitted_at;
  new.approved_by := old.approved_by;
  new.approved_at := old.approved_at;
  new.published_at := old.published_at;
  new.version := old.version;

  if new.status is distinct from old.status then
    if old.status in ('draft', 'returned') and new.status = 'submitted' then
      if not public.can_manage_meeting(new.meeting_id) then
        raise exception 'Only the meeting''s organisers can send minutes for sign-off' using errcode = 'insufficient_privilege';
      end if;
      new.prepared_by := actor;
      new.submitted_at := now();
      new.return_note := null;
      if old.status = 'returned' then
        new.version := old.version + 1;
      end if;
    elsif old.status = 'submitted' and new.status = 'returned' then
      if not public.can_sign_off_minutes(new.meeting_id, old.prepared_by) then
        raise exception 'Only the chair (or the vice chair, if the chair wrote them) can return these minutes' using errcode = 'insufficient_privilege';
      end if;
      if coalesce(btrim(new.return_note), '') = '' then
        raise exception 'Say what needs changing' using errcode = 'check_violation';
      end if;
    elsif old.status = 'submitted' and new.status = 'published' then
      if not public.can_sign_off_minutes(new.meeting_id, old.prepared_by) then
        raise exception 'Someone other than the person who wrote the minutes must sign them off: the chair, or the vice chair if the chair wrote them' using errcode = 'insufficient_privilege';
      end if;
      new.approved_by := actor;
      new.approved_at := now();
      new.published_at := now();
      new.return_note := null;
    else
      raise exception 'Minutes cannot move from % to %', old.status, new.status using errcode = 'check_violation';
    end if;
  elsif new.return_note is distinct from old.return_note then
    new.return_note := old.return_note;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_minutes_workflow on public.meeting_minutes;
create trigger trg_minutes_workflow
  before insert or update on public.meeting_minutes
  for each row execute function public.guard_minutes_workflow();

-- One snapshot for every step, so the history shows what was submitted, returned and signed.
create table if not exists public.meeting_minutes_revisions (
  id uuid primary key default gen_random_uuid(),
  minutes_id uuid not null references public.meeting_minutes(id) on delete cascade,
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  version integer not null,
  action text not null check (action in ('started', 'submitted', 'returned', 'published')),
  structured_minutes jsonb not null,
  note text,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_minutes_revisions_meeting on public.meeting_minutes_revisions (meeting_id, created_at);

create or replace function public.snapshot_minutes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.meeting_minutes_revisions (minutes_id, meeting_id, version, action, structured_minutes, note, actor_id)
    values (
      new.id, new.meeting_id, new.version,
      case when tg_op = 'INSERT' then 'started' else new.status end,
      new.structured_minutes,
      case when new.status = 'returned' then new.return_note end,
      auth.uid()
    );
  end if;
  return null;
end;
$$;

drop trigger if exists trg_minutes_snapshot on public.meeting_minutes;
create trigger trg_minutes_snapshot
  after insert or update on public.meeting_minutes
  for each row execute function public.snapshot_minutes();

alter table public.meeting_minutes_revisions enable row level security;
drop policy if exists "minutes revisions read" on public.meeting_minutes_revisions;
create policy "minutes revisions read" on public.meeting_minutes_revisions
  for select to authenticated
  using (public.can_manage_meeting(meeting_id) or public.can_review_minutes(meeting_id));

drop policy if exists "meeting minutes committee read" on public.meeting_minutes;
drop policy if exists "meeting minutes admin write" on public.meeting_minutes;
drop policy if exists "minutes read" on public.meeting_minutes;
drop policy if exists "minutes insert" on public.meeting_minutes;
drop policy if exists "minutes update" on public.meeting_minutes;
drop policy if exists "minutes delete draft" on public.meeting_minutes;

create policy "minutes read" on public.meeting_minutes
  for select to authenticated
  using (
    public.can_manage_meeting(meeting_id)
    or (status <> 'draft' and public.can_review_minutes(meeting_id))
    or (status = 'published' and public.can_read_meeting(meeting_id))
  );
create policy "minutes insert" on public.meeting_minutes
  for insert to authenticated
  with check (public.can_manage_meeting(meeting_id));
create policy "minutes update" on public.meeting_minutes
  for update to authenticated
  using (public.can_manage_meeting(meeting_id) or public.can_review_minutes(meeting_id))
  with check (public.can_manage_meeting(meeting_id) or public.can_review_minutes(meeting_id));
create policy "minutes delete draft" on public.meeting_minutes
  for delete to authenticated
  using (status = 'draft' and public.can_manage_meeting(meeting_id));

-- ======================================================================
-- Decision register: one resolution per decision line in published minutes
-- ======================================================================
create table if not exists public.meeting_resolutions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  committee_id uuid not null references public.committees(id) on delete cascade,
  agenda_order integer not null,
  seq integer not null,
  text text not null check (char_length(text) between 1 and 2000),
  minutes_version integer not null default 1,
  created_at timestamptz not null default now(),
  unique (meeting_id, agenda_order, seq)
);
create index if not exists idx_resolutions_committee on public.meeting_resolutions (committee_id, created_at desc);

alter table public.meeting_resolutions enable row level security;
drop policy if exists "resolutions read" on public.meeting_resolutions;
create policy "resolutions read" on public.meeting_resolutions
  for select to authenticated
  using (public.can_read_meeting(meeting_id));
-- No write policies: the server records resolutions after a sign-off the database allowed.

drop trigger if exists trg_audit_meeting_resolutions on public.meeting_resolutions;
create trigger trg_audit_meeting_resolutions
  after insert or update or delete on public.meeting_resolutions
  for each row execute function public.audit_row_change();

alter table public.planning_items
  add column if not exists resolution_id uuid references public.meeting_resolutions(id) on delete set null;
create index if not exists idx_planning_items_resolution on public.planning_items (resolution_id) where resolution_id is not null;

-- ======================================================================
-- Attendance register: where each record came from, and why it was changed
-- ======================================================================
alter table public.attendance
  add column if not exists source text not null default 'button'
    check (source in ('button', 'code', 'manual', 'livekit', 'zoom')),
  add column if not exists recorded_by uuid references public.profiles(id) on delete set null,
  add column if not exists correction_reason text check (correction_reason is null or char_length(correction_reason) <= 300),
  add column if not exists corrected_at timestamptz;
update public.attendance set source = marked_via::text where source = 'button' and marked_via::text <> 'button';

create or replace function public.guard_attendance_record()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    return new;
  end if;
  -- A member checking themselves in. (Anything else about yourself, such as an
  -- organiser recording their own absence, is a manual record like any other.)
  if actor = new.member_id and new.status = 'present' then
    new.source := new.marked_via::text;
    new.recorded_by := actor;
    if tg_op = 'UPDATE' then
      new.correction_reason := old.correction_reason;
      new.corrected_at := old.corrected_at;
    else
      new.correction_reason := null;
      new.corrected_at := null;
    end if;
    return new;
  end if;
  -- Someone else is recording this member: an organiser taking the register.
  new.source := 'manual';
  new.recorded_by := actor;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if coalesce(btrim(new.correction_reason), '') = '' or new.correction_reason is not distinct from old.correction_reason then
      raise exception 'Give a reason for changing a recorded attendance' using errcode = 'check_violation';
    end if;
    new.corrected_at := now();
  elsif tg_op = 'UPDATE' then
    new.correction_reason := old.correction_reason;
    new.corrected_at := old.corrected_at;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_attendance_record on public.attendance;
create trigger trg_attendance_record
  before insert or update on public.attendance
  for each row execute function public.guard_attendance_record();

-- Organisers record absences and apologies for members who didn't check in,
-- and correct records, for their own meetings only.
drop policy if exists "attendance organiser insert" on public.attendance;
create policy "attendance organiser insert" on public.attendance
  for insert to authenticated
  with check (
    public.can_manage_meeting(meeting_id)
    and exists (
      select 1 from public.meetings m
      where m.id = attendance.meeting_id and public.is_committee_member(attendance.member_id, m.committee_id)
    )
  );
drop policy if exists "attendance admin update" on public.attendance;
create policy "attendance admin update" on public.attendance
  for update to authenticated
  using (public.can_manage_meeting(meeting_id))
  with check (public.can_manage_meeting(meeting_id));
drop policy if exists "attendance read own or admin" on public.attendance;
create policy "attendance read own or admin" on public.attendance
  for select to authenticated
  using (member_id = auth.uid() or public.can_manage_meeting(meeting_id) or public.can_review_minutes(meeting_id));

-- ======================================================================
-- Meeting documents: readable by whoever can read the meeting, narrowed by access
-- ======================================================================
create or replace function public.can_read_document(d public.documents)
returns boolean
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  e record;
begin
  if d.deleted_at is not null then
    return false;
  end if;
  if d.owner_id = auth.uid() then
    return true;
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

  if d.entity_type = 'awareness_programme' then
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

  if d.access = 'officers' then
    return public.is_sc_officer();
  end if;
  return public.is_sc_officer()
    or (d.committee_id is not null and d.committee_id = public.current_user_committee_id() and public.is_active_member());
end;
$$;

-- Only a meeting's organisers attach files to it.
create or replace function public.guard_meeting_document()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and new.entity_type = 'meeting'
     and (new.entity_id is null or not public.can_manage_meeting(new.entity_id)) then
    raise exception 'Only the meeting''s organisers can add or change its documents' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_meeting_document on public.documents;
create trigger trg_meeting_document
  before insert or update on public.documents
  for each row execute function public.guard_meeting_document();
