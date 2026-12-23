-- Meetings, phase M1: schedule ahead, invite, RSVP, one lifecycle.
-- Additive: existing meetings keep working; the check-in flow sets
-- opened_at / closed_at as before and the status follows them.
-- Video providers (LiveKit, Zoom) come later: `provider` already names them,
-- but only 'in_person' and 'link' are offered for now.

-- 1. Meetings gain a lifecycle, category, timing, roles and visibility -------

alter table public.meetings
  add column if not exists description text,
  add column if not exists category text not null default 'general',
  add column if not exists status text not null default 'scheduled',
  add column if not exists ends_at timestamptz,
  add column if not exists timezone text not null default 'Africa/Accra',
  add column if not exists visibility text not null default 'committee',
  add column if not exists chair_id uuid references public.profiles (id) on delete set null,
  add column if not exists secretary_id uuid references public.profiles (id) on delete set null,
  add column if not exists provider text not null default 'in_person',
  add column if not exists join_url text,
  add column if not exists series_id uuid,
  add column if not exists cancelled_reason text,
  add column if not exists cancelled_at timestamptz;

alter table public.meetings alter column location drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meetings_category_check') then
    alter table public.meetings add constraint meetings_category_check check (category in (
      'executive', 'general', 'departmental', 'finance', 'emergency', 'working_group',
      'training', 'workshop', 'institutional', 'other'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meetings_status_check') then
    alter table public.meetings add constraint meetings_status_check check (status in (
      'draft', 'scheduled', 'open', 'live', 'completed', 'cancelled'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meetings_visibility_check') then
    alter table public.meetings add constraint meetings_visibility_check check (visibility in ('committee', 'participants'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meetings_provider_check') then
    alter table public.meetings add constraint meetings_provider_check check (provider in ('in_person', 'link', 'livekit', 'zoom'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meetings_join_url_check') then
    alter table public.meetings add constraint meetings_join_url_check check (join_url is null or join_url ~* '^https://');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meetings_ends_after_start') then
    alter table public.meetings add constraint meetings_ends_after_start check (ends_at is null or ends_at > scheduled_at);
  end if;
end $$;

-- Existing rows: status from the check-in timestamps.
update public.meetings set status = case
    when closed_at is not null then 'completed'
    when opened_at is not null then 'open'
    else 'scheduled'
  end
where status = 'scheduled';

create index if not exists idx_meetings_committee_time on public.meetings (committee_id, scheduled_at desc);
create index if not exists idx_meetings_series on public.meetings (series_id) where series_id is not null;

-- 2. One lifecycle, guarded in the database ----------------------------------
--   draft -> scheduled | cancelled
--   scheduled -> draft | open | cancelled
--   open -> live | completed | cancelled
--   live -> completed
-- completed and cancelled are final. Opening check-in (opened_at) and closing
-- it (closed_at) move the status along, so the existing actions keep working.

create or replace function public.meeting_status_allowed(p_from text, p_to text)
returns boolean
language sql
immutable
as $$
  select p_from = p_to or (p_from, p_to) in (
    ('draft', 'scheduled'), ('draft', 'cancelled'),
    ('scheduled', 'draft'), ('scheduled', 'open'), ('scheduled', 'cancelled'),
    ('open', 'live'), ('open', 'completed'), ('open', 'cancelled'),
    ('live', 'completed')
  )
$$;

create or replace function public.guard_meeting_lifecycle()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if new.closed_at is not null then
      new.status := 'completed';
    elsif new.opened_at is not null and new.status in ('draft', 'scheduled') then
      new.status := 'open';
    end if;
    return new;
  end if;

  -- Follow the check-in timestamps.
  if new.closed_at is not null and old.closed_at is null and new.status in ('open', 'live', 'scheduled') then
    new.status := 'completed';
  elsif new.opened_at is not null and old.opened_at is null and new.status in ('draft', 'scheduled') then
    new.status := 'open';
  end if;

  if not public.meeting_status_allowed(old.status, new.status) then
    raise exception 'A meeting cannot move from % to %', old.status, new.status
      using errcode = 'check_violation';
  end if;

  if old.status in ('completed', 'cancelled') and (
       new.scheduled_at is distinct from old.scheduled_at
    or new.ends_at is distinct from old.ends_at
    or new.title is distinct from old.title) then
    raise exception 'This meeting is % and can no longer be changed', old.status
      using errcode = 'check_violation';
  end if;

  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_meetings_lifecycle on public.meetings;
create trigger trg_meetings_lifecycle
before insert or update on public.meetings
for each row execute function public.guard_meeting_lifecycle();

-- 3. Invitations and RSVP -----------------------------------------------------

create table if not exists public.meeting_participants (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('chair', 'secretary', 'presenter', 'member')),
  rsvp text not null default 'pending' check (rsvp in ('pending', 'accepted', 'declined', 'tentative')),
  rsvp_note text check (rsvp_note is null or length(rsvp_note) <= 300),
  invited_by uuid references public.profiles (id) on delete set null,
  invited_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (meeting_id, profile_id)
);

create index if not exists idx_meeting_participants_profile on public.meeting_participants (profile_id, rsvp);

alter table public.meeting_participants enable row level security;

-- Is the signed-in user invited to this meeting? Security definer so policies
-- on meetings can ask without recursing into participant policies.
create or replace function public.is_meeting_participant(p_meeting uuid)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select exists (
    select 1 from public.meeting_participants mp
    where mp.meeting_id = p_meeting and mp.profile_id = auth.uid()
  )
$$;

create or replace function public.can_manage_meeting(p_meeting uuid)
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
      and m.committee_id = public.current_user_committee_id()
      and (public.is_committee_admin() or m.chair_id = auth.uid() or m.secretary_id = auth.uid())
  )
$$;

create or replace function public.can_read_meeting(p_meeting uuid)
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
            public.can_manage_meeting(m.id)
            or (m.status <> 'draft' and (m.visibility = 'committee' or public.is_meeting_participant(m.id)))
          )
        )
      )
  )
$$;

revoke all on function public.is_meeting_participant(uuid) from public;
revoke all on function public.can_manage_meeting(uuid) from public;
revoke all on function public.can_read_meeting(uuid) from public;
grant execute on function public.is_meeting_participant(uuid) to authenticated;
grant execute on function public.can_manage_meeting(uuid) to authenticated;
grant execute on function public.can_read_meeting(uuid) to authenticated;

drop policy if exists "meeting participants read" on public.meeting_participants;
create policy "meeting participants read"
on public.meeting_participants for select
to authenticated
using (profile_id = auth.uid() or public.can_read_meeting(meeting_id));

drop policy if exists "meeting participants manage" on public.meeting_participants;
create policy "meeting participants manage"
on public.meeting_participants for all
to authenticated
using (public.can_manage_meeting(meeting_id))
with check (
  public.can_manage_meeting(meeting_id)
  and public.is_committee_member(profile_id, (select m.committee_id from public.meetings m where m.id = meeting_id))
);

drop policy if exists "meeting participants answer own invitation" on public.meeting_participants;
create policy "meeting participants answer own invitation"
on public.meeting_participants for update
to authenticated
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

-- An invitee may only change their own answer, and not once the meeting is over.
create or replace function public.guard_meeting_rsvp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if public.can_manage_meeting(old.meeting_id) then
    if new.rsvp is distinct from old.rsvp then new.responded_at := now(); end if;
    return new;
  end if;
  if new.meeting_id is distinct from old.meeting_id
    or new.profile_id is distinct from old.profile_id
    or new.role is distinct from old.role
    or new.invited_by is distinct from old.invited_by
    or new.invited_at is distinct from old.invited_at then
    raise exception 'You can only change your own answer' using errcode = 'insufficient_privilege';
  end if;
  select status into v_status from public.meetings where id = old.meeting_id;
  if v_status in ('completed', 'cancelled') then
    raise exception 'This meeting is % and no longer takes answers', v_status using errcode = 'check_violation';
  end if;
  new.responded_at := now();
  return new;
end;
$$;

drop trigger if exists trg_meeting_rsvp_guard on public.meeting_participants;
create trigger trg_meeting_rsvp_guard
before update on public.meeting_participants
for each row execute function public.guard_meeting_rsvp();

drop trigger if exists trg_audit_meeting_participants on public.meeting_participants;
create trigger trg_audit_meeting_participants
after insert or update or delete on public.meeting_participants
for each row execute function public.audit_row_change();

-- 4. Meetings: read by visibility, drafts only for those who manage them ------

drop policy if exists "committee meetings read" on public.meetings;
create policy "committee meetings read"
on public.meetings for select
to authenticated
using (
  public.is_sc_officer()
  or (
    committee_id = public.current_user_committee_id()
    and (
      public.is_committee_admin()
      or chair_id = auth.uid()
      or secretary_id = auth.uid()
      or (status <> 'draft' and (visibility = 'committee' or public.is_meeting_participant(id)))
    )
  )
);

-- The meeting's own chair or secretary may run it even without an admin role.
drop policy if exists "meeting roles update" on public.meetings;
create policy "meeting roles update"
on public.meetings for update
to authenticated
using (committee_id = public.current_user_committee_id() and (chair_id = auth.uid() or secretary_id = auth.uid()))
with check (committee_id = public.current_user_committee_id() and (chair_id = auth.uid() or secretary_id = auth.uid()));

-- ---------- day-before reminders ----------
alter table public.meetings add column if not exists reminder_sent_at timestamptz;
