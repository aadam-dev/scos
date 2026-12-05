-- SCOS global platform foundation
-- Roles (member/officer), committee positions, committee geo + status,
-- generalised events, awareness reporting, announcements, finance, invites,
-- audit log, RLS for all of the above, and placeholder committees for the map.
--
-- Idempotent where practical (enums, columns, tables, indexes, triggers, policies).
-- sc_webinars is intentionally left intact; `events` is the generalised successor.

-- ---------------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------------

do $$ begin
  create type public.platform_role as enum ('member', 'officer');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.committee_position as enum (
    'none', 'vice_chair', 'assistant_secretary', 'treasurer', 'outreach', 'events', 'it'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.committee_status as enum ('draft', 'active', 'paused', 'archived');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.event_type as enum (
    'webinar', 'workshop', 'outreach', 'meeting', 'training', 'fundraiser', 'social', 'other'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.event_status as enum ('draft', 'scheduled', 'live', 'completed', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.awareness_report_status as enum ('draft', 'submitted', 'returned', 'accepted');
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- 2. committees: geo + lifecycle (slug already exists)
-- ---------------------------------------------------------------------------

alter table public.committees
  add column if not exists country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  add column if not exists city text,
  add column if not exists lat double precision check (lat is null or lat between -90 and 90),
  add column if not exists lon double precision check (lon is null or lon between -180 and 180),
  add column if not exists status public.committee_status not null default 'active',
  add column if not exists is_public boolean not null default true,
  add column if not exists founded_on date,
  add column if not exists is_placeholder boolean not null default false;

create index if not exists idx_committees_public_geo
  on public.committees (is_public, status)
  where is_public = true;

-- ---------------------------------------------------------------------------
-- 3. profiles: platform role, committee position, tour progress
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists platform_role public.platform_role not null default 'member',
  add column if not exists "position" public.committee_position not null default 'none',
  add column if not exists tour_progress jsonb default '{}'::jsonb;

create index if not exists idx_profiles_platform_role
  on public.profiles (platform_role)
  where platform_role = 'officer';

-- ---------------------------------------------------------------------------
-- 4. Helpers
--    SECURITY DEFINER so policies on profiles can call them without recursing
--    into profiles RLS.
-- ---------------------------------------------------------------------------

create or replace function public.is_sc_officer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.platform_role = 'officer' from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

create or replace function public.can_read_committee(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    public.is_sc_officer()
    or (
      cid is not null
      and cid = (select p.committee_id from public.profiles p where p.id = auth.uid())
    ),
    false
  )
$$;

revoke all on function public.is_sc_officer() from public, anon;
revoke all on function public.can_read_committee(uuid) from public, anon;
grant execute on function public.is_sc_officer() to authenticated, service_role;
grant execute on function public.can_read_committee(uuid) to authenticated, service_role;

-- Prevent self-promotion: only officers (or trusted server contexts where
-- auth.uid() is null, e.g. service role / auth triggers) may set platform_role.
-- Committee positions may be changed by officers or committee admins only.
create or replace function public.prevent_platform_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_sc_officer() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.platform_role <> 'member' then
      raise exception 'Only SC officers can grant the officer platform role.';
    end if;
    if new."position" <> 'none' and not public.is_committee_admin() then
      raise exception 'Only committee admins or SC officers can assign committee positions.';
    end if;
  else
    if new.platform_role <> old.platform_role then
      raise exception 'Only SC officers can change the platform role.';
    end if;
    if new."position" <> old."position" and not public.is_committee_admin() then
      raise exception 'Only committee admins or SC officers can change committee positions.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_platform_privilege_escalation() from public, anon, authenticated;

drop trigger if exists trg_profiles_prevent_platform_escalation on public.profiles;
create trigger trg_profiles_prevent_platform_escalation
before insert or update on public.profiles
for each row execute function public.prevent_platform_privilege_escalation();

-- ---------------------------------------------------------------------------
-- 5. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  committee_id uuid references public.committees (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid references public.committees (id) on delete cascade, -- null = global event
  title text not null,
  summary text not null default '',
  event_type public.event_type not null default 'webinar',
  status public.event_status not null default 'draft',
  starts_at timestamptz not null,
  ends_at timestamptz,
  timezone text not null default 'Africa/Accra',
  location text,
  join_url text,
  registration_url text,
  audience text,
  contact_email text,
  hours_suggest numeric check (hours_suggest is null or hours_suggest >= 0),
  published boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);

create table if not exists public.event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'going' check (status in ('going', 'interested', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (event_id, profile_id)
);

create table if not exists public.awareness_cycles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_on date not null,
  ends_on date not null,
  deadline timestamptz,
  template jsonb not null default '{}'::jsonb,
  opened_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists public.awareness_reports (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.awareness_cycles (id) on delete cascade,
  committee_id uuid not null references public.committees (id) on delete cascade,
  status public.awareness_report_status not null default 'draft',
  activities jsonb not null default '[]'::jsonb,
  reach jsonb not null default '{}'::jsonb,
  funds jsonb not null default '{}'::jsonb,
  evidence_paths text[] not null default '{}',
  lessons text,
  officer_notes text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cycle_id, committee_id)
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global', 'committee')),
  committee_id uuid references public.committees (id) on delete cascade,
  title text not null,
  body text not null,
  created_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (scope = 'global' and committee_id is null)
    or (scope = 'committee' and committee_id is not null)
  )
);

create table if not exists public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  campaign text,
  entry_type text not null check (entry_type in ('in', 'out')),
  amount numeric not null check (amount >= 0),
  currency text not null default 'GHS',
  note text,
  receipt_path text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.officer_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  invited_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.committee_invites (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  email text not null,
  role public.committee_role not null default 'member',
  invited_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_audit_log_committee_created
  on public.audit_log (committee_id, created_at desc);
create index if not exists idx_audit_log_actor
  on public.audit_log (actor_id, created_at desc);
create index if not exists idx_audit_log_entity
  on public.audit_log (entity_type, entity_id);

create index if not exists idx_events_upcoming
  on public.events (published, starts_at);
create index if not exists idx_events_committee_starts
  on public.events (committee_id, starts_at);

create index if not exists idx_event_rsvps_profile
  on public.event_rsvps (profile_id);

create index if not exists idx_awareness_reports_committee
  on public.awareness_reports (committee_id, status);

create index if not exists idx_announcements_scope_published
  on public.announcements (scope, committee_id, published_at desc);

create index if not exists idx_finance_entries_committee_created
  on public.finance_entries (committee_id, created_at desc);

create unique index if not exists idx_officer_invites_open_email
  on public.officer_invites (lower(email))
  where accepted_at is null;
create unique index if not exists idx_committee_invites_open_email
  on public.committee_invites (committee_id, lower(email))
  where accepted_at is null;

-- updated_at triggers
drop trigger if exists trg_events_updated on public.events;
create trigger trg_events_updated
before update on public.events
for each row execute function public.touch_updated_at();

drop trigger if exists trg_awareness_reports_updated on public.awareness_reports;
create trigger trg_awareness_reports_updated
before update on public.awareness_reports
for each row execute function public.touch_updated_at();

-- Awareness report review guard: committee admins can draft/submit, but only
-- officers can return/accept or write review fields.
create or replace function public.guard_awareness_report_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- OLD is not assigned on INSERT, so branch on tg_op with nested ifs
  -- (plpgsql does not guarantee AND/OR short-circuiting).
  if tg_op = 'INSERT' then
    if new.status = 'submitted' then
      new.submitted_at = coalesce(new.submitted_at, now());
    end if;
  else
    if new.status = 'submitted' and old.status is distinct from 'submitted' then
      new.submitted_at = now(); -- (re)submission stamps a fresh time
    end if;
  end if;

  if auth.uid() is null or public.is_sc_officer() then
    if tg_op = 'UPDATE' then
      if new.status in ('returned', 'accepted') and old.status is distinct from new.status then
        new.reviewed_at = coalesce(new.reviewed_at, now());
        new.reviewed_by = coalesce(new.reviewed_by, auth.uid());
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'submitted')
       or new.officer_notes is not null
       or new.reviewed_at is not null
       or new.reviewed_by is not null then
      raise exception 'Committees cannot set review fields or review status on awareness reports.';
    end if;
  else
    if new.status in ('returned', 'accepted') and new.status is distinct from old.status then
      raise exception 'Only SC officers can return or accept awareness reports.';
    end if;
    if new.officer_notes is distinct from old.officer_notes
       or new.reviewed_at is distinct from old.reviewed_at
       or new.reviewed_by is distinct from old.reviewed_by then
      raise exception 'Only SC officers can edit review fields on awareness reports.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_awareness_report_review() from public, anon, authenticated;

drop trigger if exists trg_awareness_reports_guard on public.awareness_reports;
create trigger trg_awareness_reports_guard
before insert or update on public.awareness_reports
for each row execute function public.guard_awareness_report_review();

-- ---------------------------------------------------------------------------
-- 6. RLS
-- ---------------------------------------------------------------------------

alter table public.audit_log enable row level security;
alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.awareness_cycles enable row level security;
alter table public.awareness_reports enable row level security;
alter table public.announcements enable row level security;
alter table public.finance_entries enable row level security;
alter table public.officer_invites enable row level security;
alter table public.committee_invites enable row level security;

-- committees: officers see and manage everything
drop policy if exists "officers read all committees" on public.committees;
create policy "officers read all committees"
on public.committees for select
to authenticated
using (public.is_sc_officer());

drop policy if exists "officers manage committees" on public.committees;
create policy "officers manage committees"
on public.committees for all
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

-- profiles: officers read all and manage roles/positions
drop policy if exists "officers read all profiles" on public.profiles;
create policy "officers read all profiles"
on public.profiles for select
to authenticated
using (public.is_sc_officer());

drop policy if exists "officers update profiles" on public.profiles;
create policy "officers update profiles"
on public.profiles for update
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

-- audit_log: append-only; officers read all, committee admins read their own committee
drop policy if exists "audit log read" on public.audit_log;
create policy "audit log read"
on public.audit_log for select
to authenticated
using (
  public.is_sc_officer()
  or (
    committee_id is not null
    and committee_id = public.current_user_committee_id()
    and public.is_committee_admin()
  )
);

drop policy if exists "audit log insert own actions" on public.audit_log;
create policy "audit log insert own actions"
on public.audit_log for insert
to authenticated
with check (
  actor_id = auth.uid()
  and (
    public.is_sc_officer()
    or (committee_id is not null and committee_id = public.current_user_committee_id())
  )
);

-- events
drop policy if exists "public read published events" on public.events;
create policy "public read published events"
on public.events for select
to anon, authenticated
using (published = true);

drop policy if exists "officers manage events" on public.events;
create policy "officers manage events"
on public.events for all
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

drop policy if exists "committee admins manage events" on public.events;
create policy "committee admins manage events"
on public.events for all
to authenticated
using (
  committee_id is not null
  and committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
)
with check (
  committee_id is not null
  and committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
);

-- event_rsvps
drop policy if exists "rsvps read own" on public.event_rsvps;
create policy "rsvps read own"
on public.event_rsvps for select
to authenticated
using (profile_id = auth.uid());

drop policy if exists "rsvps read officers or committee admins" on public.event_rsvps;
create policy "rsvps read officers or committee admins"
on public.event_rsvps for select
to authenticated
using (
  public.is_sc_officer()
  or (
    public.is_committee_admin()
    and exists (
      select 1
      from public.events e
      where e.id = event_rsvps.event_id
        and e.committee_id = public.current_user_committee_id()
    )
  )
);

drop policy if exists "rsvps insert own" on public.event_rsvps;
create policy "rsvps insert own"
on public.event_rsvps for insert
to authenticated
with check (
  profile_id = auth.uid()
  and exists (
    select 1 from public.events e
    where e.id = event_rsvps.event_id and e.published = true
  )
);

drop policy if exists "rsvps update own" on public.event_rsvps;
create policy "rsvps update own"
on public.event_rsvps for update
to authenticated
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

drop policy if exists "rsvps delete own" on public.event_rsvps;
create policy "rsvps delete own"
on public.event_rsvps for delete
to authenticated
using (profile_id = auth.uid());

-- awareness_cycles: every signed-in member can see cycles; officers manage
drop policy if exists "authenticated read awareness cycles" on public.awareness_cycles;
create policy "authenticated read awareness cycles"
on public.awareness_cycles for select
to authenticated
using (true);

drop policy if exists "officers manage awareness cycles" on public.awareness_cycles;
create policy "officers manage awareness cycles"
on public.awareness_cycles for all
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

-- awareness_reports
drop policy if exists "officers manage awareness reports" on public.awareness_reports;
create policy "officers manage awareness reports"
on public.awareness_reports for all
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

drop policy if exists "committee admins read awareness reports" on public.awareness_reports;
create policy "committee admins read awareness reports"
on public.awareness_reports for select
to authenticated
using (
  committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
);

drop policy if exists "members read accepted awareness reports" on public.awareness_reports;
create policy "members read accepted awareness reports"
on public.awareness_reports for select
to authenticated
using (
  status = 'accepted'
  and committee_id = public.current_user_committee_id()
);

drop policy if exists "committee admins insert awareness reports" on public.awareness_reports;
create policy "committee admins insert awareness reports"
on public.awareness_reports for insert
to authenticated
with check (
  committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
  and status in ('draft', 'submitted')
);

drop policy if exists "committee admins update open awareness reports" on public.awareness_reports;
create policy "committee admins update open awareness reports"
on public.awareness_reports for update
to authenticated
using (
  committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
  and status in ('draft', 'returned')
)
with check (
  committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
  and status in ('draft', 'submitted')
);

-- announcements
drop policy if exists "read published announcements" on public.announcements;
create policy "read published announcements"
on public.announcements for select
to authenticated
using (
  published_at is not null
  and published_at <= now()
  and (
    scope = 'global'
    or (scope = 'committee' and committee_id = public.current_user_committee_id())
  )
);

drop policy if exists "officers manage announcements" on public.announcements;
create policy "officers manage announcements"
on public.announcements for all
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

drop policy if exists "committee admins manage committee announcements" on public.announcements;
create policy "committee admins manage committee announcements"
on public.announcements for all
to authenticated
using (
  scope = 'committee'
  and committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
)
with check (
  scope = 'committee'
  and committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
);

-- finance_entries: committee admins manage their own ledger; officers read all
drop policy if exists "officers read finance entries" on public.finance_entries;
create policy "officers read finance entries"
on public.finance_entries for select
to authenticated
using (public.is_sc_officer());

drop policy if exists "committee admins manage finance entries" on public.finance_entries;
create policy "committee admins manage finance entries"
on public.finance_entries for all
to authenticated
using (
  committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
)
with check (
  committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
);

-- officer_invites: officers only (invite acceptance runs server-side with service role)
drop policy if exists "officers manage officer invites" on public.officer_invites;
create policy "officers manage officer invites"
on public.officer_invites for all
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

-- committee_invites
drop policy if exists "officers manage committee invites" on public.committee_invites;
create policy "officers manage committee invites"
on public.committee_invites for all
to authenticated
using (public.is_sc_officer())
with check (public.is_sc_officer());

drop policy if exists "committee admins manage committee invites" on public.committee_invites;
create policy "committee admins manage committee invites"
on public.committee_invites for all
to authenticated
using (
  committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
)
with check (
  committee_id = public.current_user_committee_id()
  and public.is_committee_admin()
);

-- ---------------------------------------------------------------------------
-- Public map view: safe committee columns only (no chair/secretary names).
-- Runs with owner privileges on purpose so anon visitors can see the map
-- without needing a table-level policy that would expose private columns.
-- ---------------------------------------------------------------------------

create or replace view public.public_committees as
select
  c.id,
  c.name,
  c.slug,
  c.city,
  c.country,
  c.country_code,
  c.lat,
  c.lon,
  c.status,
  c.founded_on,
  c.is_placeholder
from public.committees c
where c.is_public = true
  and c.status in ('active', 'paused');

grant select on public.public_committees to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Seed: enrich existing Accra committee + ~25 placeholder committees
-- ---------------------------------------------------------------------------

-- Existing Accra committee (slug accra-sc) gets geo data if it has none yet.
update public.committees
set
  country_code = coalesce(country_code, 'GH'),
  city = coalesce(city, 'Accra'),
  lat = coalesce(lat, 5.6037),
  lon = coalesce(lon, -0.1870)
where slug in ('accra', 'accra-sc')
   or name ilike '%Accra%';

-- Placeholders are is_active = false so they stay out of the signup/join
-- committee pickers (policy "authenticated list active committees"), while
-- is_public = true keeps them on the public map via public.public_committees.
insert into public.committees (
  name, location, chair_name, secretary_name, semester_start, semester_end,
  slug, country, country_code, city, lat, lon,
  status, is_public, is_placeholder, is_active
)
select
  v.city || ' Student Committee',
  v.city || ', ' || v.country,
  'Placeholder',
  'Placeholder',
  date '2027-01-01',
  date '2027-06-30',
  v.slug, v.country, v.country_code, v.city, v.lat, v.lon,
  'active'::public.committee_status, true, true, false
from (
  values
    ('accra-sc',        'Accra',         'Ghana',                'GH',   5.6037,   -0.1870),
    ('lagos-sc',        'Lagos',         'Nigeria',              'NG',   6.5244,    3.3792),
    ('cairo-sc',        'Cairo',         'Egypt',                'EG',  30.0444,   31.2357),
    ('amman-sc',        'Amman',         'Jordan',               'JO',  31.9454,   35.9284),
    ('istanbul-sc',     'Istanbul',      'Turkey',               'TR',  41.0082,   28.9784),
    ('kuala-lumpur-sc', 'Kuala Lumpur',  'Malaysia',             'MY',   3.1390,  101.6869),
    ('jakarta-sc',      'Jakarta',       'Indonesia',            'ID',  -6.2088,  106.8456),
    ('london-sc',       'London',        'United Kingdom',       'GB',  51.5074,   -0.1278),
    ('toronto-sc',      'Toronto',       'Canada',               'CA',  43.6532,  -79.3832),
    ('new-york-sc',     'New York',      'United States',        'US',  40.7128,  -74.0060),
    ('johannesburg-sc', 'Johannesburg',  'South Africa',         'ZA', -26.2041,   28.0473),
    ('nairobi-sc',      'Nairobi',       'Kenya',                'KE',  -1.2921,   36.8219),
    ('dakar-sc',        'Dakar',         'Senegal',              'SN',  14.7167,  -17.4677),
    ('rabat-sc',        'Rabat',         'Morocco',              'MA',  34.0209,   -6.8416),
    ('tunis-sc',        'Tunis',         'Tunisia',              'TN',  36.8065,   10.1815),
    ('beirut-sc',       'Beirut',        'Lebanon',              'LB',  33.8938,   35.5018),
    ('ramallah-sc',     'Ramallah',      'Palestine',            'PS',  31.9038,   35.2034),
    ('dubai-sc',        'Dubai',         'United Arab Emirates', 'AE',  25.2048,   55.2708),
    ('islamabad-sc',    'Islamabad',     'Pakistan',             'PK',  33.6844,   73.0479),
    ('dhaka-sc',        'Dhaka',         'Bangladesh',           'BD',  23.8103,   90.4125),
    ('mumbai-sc',       'Mumbai',        'India',                'IN',  19.0760,   72.8777),
    ('singapore-sc',    'Singapore',     'Singapore',            'SG',   1.3521,  103.8198),
    ('sydney-sc',       'Sydney',        'Australia',            'AU', -33.8688,  151.2093),
    ('berlin-sc',       'Berlin',        'Germany',              'DE',  52.5200,   13.4050),
    ('paris-sc',        'Paris',         'France',               'FR',  48.8566,    2.3522)
) as v (slug, city, country, country_code, lat, lon)
where not exists (
  select 1
  from public.committees c
  where c.slug = v.slug
     or c.name = v.city || ' Student Committee'
     or (v.city = 'Accra' and (c.name ilike '%Accra%' or c.slug in ('accra', 'accra-sc')))
)
on conflict do nothing;
