-- Event attendance (additive to 20261205190000_global_platform_foundation).
-- Used by src/actions/events.ts markAttendance / suggestEventHours.

create table if not exists public.event_attendance (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  attended boolean not null default true,
  marked_by uuid references public.profiles (id) on delete set null,
  marked_at timestamptz not null default now(),
  unique (event_id, profile_id)
);

create index if not exists idx_event_attendance_profile
  on public.event_attendance (profile_id);

alter table public.event_attendance enable row level security;

drop policy if exists "attendance read own" on public.event_attendance;
create policy "attendance read own"
on public.event_attendance for select
to authenticated
using (profile_id = auth.uid());

drop policy if exists "attendance officers manage" on public.event_attendance;
create policy "attendance officers manage"
on public.event_attendance for all
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

drop policy if exists "attendance committee admins manage" on public.event_attendance;
create policy "attendance committee admins manage"
on public.event_attendance for all
to authenticated
using (
  public.is_committee_admin()
  and exists (
    select 1 from public.events e
    where e.id = event_attendance.event_id
      and e.committee_id = public.current_user_committee_id()
  )
)
with check (
  public.is_committee_admin()
  and exists (
    select 1 from public.events e
    where e.id = event_attendance.event_id
      and e.committee_id = public.current_user_committee_id()
  )
);
