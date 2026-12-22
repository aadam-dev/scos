-- Stage AW: the shared documents record and the Awareness Month report builder.
-- docs/audit/gap-register.md G-09 to G-13. Additive: no existing column or row is removed.
--
-- Files live in the private `documents` bucket. Only the server (service role) reads
-- or writes objects there; every download goes through /api/documents/[id], which
-- first reads the `documents` row as the signed-in person, so RLS on this table is
-- the access rule for the file itself.

-- ---------------------------------------------------------------------------
-- 1. Storage bucket (private, service role only: no storage.objects policies)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 26214400)
on conflict (id) do update set public = false;

-- ---------------------------------------------------------------------------
-- 2. Awareness cycle settings and report sign-off
-- ---------------------------------------------------------------------------

alter table public.awareness_cycles
  add column if not exists theme text,
  add column if not exists allow_individual boolean not null default true,
  add column if not exists photo_consent_required boolean not null default true;

alter table public.awareness_reports
  add column if not exists internal_status text not null default 'compiling'
    check (internal_status in ('compiling', 'chair_review', 'ready')),
  add column if not exists prepared_by uuid references public.profiles (id) on delete set null,
  add column if not exists chair_approved_by uuid references public.profiles (id) on delete set null,
  add column if not exists chair_approved_at timestamptz,
  add column if not exists chair_review_note text,
  add column if not exists deadline_override timestamptz,
  add column if not exists version int not null default 0,
  add column if not exists pdf_document_id uuid;

-- ---------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------

/** The committee's report for a cycle is still open for edits (none yet, draft or returned). */
create or replace function public.awareness_editable(p_cycle uuid, p_committee uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select r.status in ('draft', 'returned')
     from public.awareness_reports r
     where r.cycle_id = p_cycle and r.committee_id = p_committee),
    true
  )
$$;

/** Officers see a committee's evidence once the report has gone to them (submitted, returned or accepted). */
create or replace function public.awareness_visible_to_officers(p_cycle uuid, p_committee uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select r.status in ('submitted', 'returned', 'accepted')
     from public.awareness_reports r
     where r.cycle_id = p_cycle and r.committee_id = p_committee),
    false
  )
$$;

alter function public.awareness_editable(uuid, uuid) set row_security = off;

/**
 * Members only read their own profile (init_scos), but tagging, the @ picker and the
 * report credits need teammates' names. This returns the minimum: no email or phone.
 * Officers may ask for any committee; everyone else gets only their own.
 */
create or replace function public.committee_directory(p_committee uuid default null)
returns table (id uuid, full_name text, role text, "position" text, avatar_url text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.role::text, p.position::text, p.avatar_url
  from public.profiles p
  where p.membership_status = 'active'
    and (
      -- an officer looking at a named committee
      (p_committee is not null and public.is_sc_officer() and p.committee_id = p_committee)
      -- a member looking at their own committee
      or (
        public.is_active_member()
        and p.committee_id = public.current_user_committee_id()
        and (p_committee is null or p_committee = public.current_user_committee_id())
      )
    )
  order by p.full_name
$$;
alter function public.committee_directory(uuid) set row_security = off;
revoke all on function public.committee_directory(uuid) from public, anon;
grant execute on function public.committee_directory(uuid) to authenticated, service_role;

/** Whether a profile belongs to a committee as an active member (used by tag checks). */
create or replace function public.is_committee_member(p_profile uuid, p_committee uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_profile and p.committee_id = p_committee and p.membership_status = 'active'
  )
$$;
alter function public.is_committee_member(uuid, uuid) set row_security = off;
revoke all on function public.is_committee_member(uuid, uuid) from public, anon;
grant execute on function public.is_committee_member(uuid, uuid) to authenticated, service_role;

alter function public.awareness_visible_to_officers(uuid, uuid) set row_security = off;
revoke all on function public.awareness_editable(uuid, uuid) from public, anon;
revoke all on function public.awareness_visible_to_officers(uuid, uuid) from public, anon;
grant execute on function public.awareness_editable(uuid, uuid) to authenticated, service_role;
grant execute on function public.awareness_visible_to_officers(uuid, uuid) to authenticated, service_role;

/** Chair, or vice chair by position: the people who may sign off a committee report. */
create or replace function public.is_committee_chair_level()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.role = 'chair' or p."position" = 'vice_chair'
     from public.profiles p where p.id = auth.uid()),
    false
  )
$$;
alter function public.is_committee_chair_level() set row_security = off;
revoke all on function public.is_committee_chair_level() from public, anon;
grant execute on function public.is_committee_chair_level() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Awareness evidence
-- ---------------------------------------------------------------------------

create table if not exists public.awareness_entries (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.awareness_cycles (id) on delete cascade,
  committee_id uuid not null references public.committees (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete restrict,
  kind text not null check (kind in ('team_activity', 'individual_outreach', 'promo_post', 'other')),
  title text not null check (char_length(title) between 3 and 160),
  happened_on date,
  description text not null default '',
  place text,
  platform text,
  reach_estimate int check (reach_estimate is null or reach_estimate >= 0),
  linked_activity_id uuid references public.activities (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'ready', 'included', 'excluded')),
  exclude_reason text,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_awareness_entries_report
  on public.awareness_entries (cycle_id, committee_id, kind, sort);
create index if not exists idx_awareness_entries_author on public.awareness_entries (author_id);
create unique index if not exists idx_awareness_entries_activity
  on public.awareness_entries (cycle_id, linked_activity_id) where linked_activity_id is not null;

create table if not exists public.awareness_entry_members (
  entry_id uuid not null references public.awareness_entries (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  -- null: not answered yet; true: confirmed; false: asked to be removed
  confirmed boolean,
  created_at timestamptz not null default now(),
  primary key (entry_id, profile_id)
);
create index if not exists idx_awareness_entry_members_profile on public.awareness_entry_members (profile_id);

-- ---------------------------------------------------------------------------
-- 5. Documents (shared by Awareness now; meetings, events and finance later)
-- ---------------------------------------------------------------------------

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid references public.committees (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete set null,
  entity_type text not null check (entity_type in (
    'awareness_entry', 'awareness_report', 'awareness_programme', 'meeting', 'event', 'activity', 'finance_entry', 'committee'
  )),
  entity_id uuid,
  kind text not null default 'document' check (kind in ('image', 'evidence', 'document', 'report_pdf', 'export')),
  storage_backend text not null default 'supabase' check (storage_backend in ('supabase', 'drive')),
  storage_bucket text not null default 'documents',
  storage_ref text not null,
  name text not null,
  mime text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  sha256 text,
  width int,
  height int,
  caption text,
  sort int not null default 0,
  shows_people boolean not null default false,
  consent_confirmed boolean not null default false,
  access text not null default 'committee' check (access in ('participants', 'committee', 'officers')),
  downloadable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_documents_entity on public.documents (entity_type, entity_id) where deleted_at is null;
create index if not exists idx_documents_committee on public.documents (committee_id, created_at desc);
create index if not exists idx_documents_sha on public.documents (committee_id, sha256) where sha256 is not null;

/** Whether the signed-in person may read this document row (and so download the file). */
create or replace function public.can_read_document(d public.documents)
returns boolean
language plpgsql
stable
security definer
set search_path = public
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

  if d.access = 'officers' then
    return public.is_sc_officer();
  end if;
  return public.is_sc_officer()
    or (d.committee_id is not null and d.committee_id = public.current_user_committee_id() and public.is_active_member());
end;
$$;
alter function public.can_read_document(public.documents) set row_security = off;
revoke all on function public.can_read_document(public.documents) from public, anon;
grant execute on function public.can_read_document(public.documents) to authenticated, service_role;

alter table public.documents enable row level security;

drop policy if exists "documents read" on public.documents;
create policy "documents read"
on public.documents for select
to authenticated
using (public.can_read_document(documents));

drop policy if exists "documents insert own" on public.documents;
create policy "documents insert own"
on public.documents for insert
to authenticated
with check (
  owner_id = auth.uid()
  and public.is_active_member()
  and (committee_id = public.current_user_committee_id() or public.is_sc_officer())
);

drop policy if exists "documents update owner or admin" on public.documents;
create policy "documents update owner or admin"
on public.documents for update
to authenticated
using (
  owner_id = auth.uid()
  or (committee_id = public.current_user_committee_id() and public.is_committee_admin())
  or public.is_sc_officer()
)
with check (
  owner_id = auth.uid()
  or (committee_id = public.current_user_committee_id() and public.is_committee_admin())
  or public.is_sc_officer()
);
-- No delete policy: documents are soft-deleted with deleted_at, so the record survives.

-- ---------------------------------------------------------------------------
-- 6. Report sections, comments, versions
-- ---------------------------------------------------------------------------

create table if not exists public.awareness_report_sections (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.awareness_reports (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  title text not null,
  position int not null default 0,
  source text not null default 'narrative' check (source in (
    'narrative', 'figures', 'team', 'individual', 'promo', 'funds', 'credits', 'cover'
  )),
  required boolean not null default false,
  hint text,
  body jsonb not null default '{}'::jsonb,
  complete boolean not null default false,
  locked_by uuid references public.profiles (id) on delete set null,
  locked_at timestamptz,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (report_id, key)
);

create table if not exists public.awareness_comments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.awareness_reports (id) on delete cascade,
  section_key text,
  entry_id uuid references public.awareness_entries (id) on delete cascade,
  parent_id uuid references public.awareness_comments (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete restrict,
  body text not null check (char_length(body) between 1 and 4000),
  mentions uuid[] not null default '{}',
  from_officer boolean not null default false,
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_awareness_comments_report on public.awareness_comments (report_id, created_at);

create table if not exists public.awareness_report_versions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.awareness_reports (id) on delete cascade,
  version int not null,
  status text not null,
  snapshot jsonb not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (report_id, version)
);

-- ---------------------------------------------------------------------------
-- 7. Live tracker signal: a content-free ping per change, safe for officers to see
-- ---------------------------------------------------------------------------

create table if not exists public.awareness_pings (
  id bigint generated always as identity primary key,
  cycle_id uuid not null,
  committee_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists idx_awareness_pings_cycle on public.awareness_pings (cycle_id, at desc);

alter table public.awareness_pings enable row level security;
drop policy if exists "awareness pings read" on public.awareness_pings;
create policy "awareness pings read"
on public.awareness_pings for select
to authenticated
using (public.is_sc_officer() or committee_id = public.current_user_committee_id());

create or replace function public.awareness_ping()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c uuid;
  m uuid;
  rid uuid;
begin
  -- OLD is unassigned on INSERT and NEW on DELETE, so branch on tg_op first.
  if tg_table_name in ('awareness_entries', 'awareness_reports') then
    if tg_op = 'DELETE' then
      c := old.cycle_id;
      m := old.committee_id;
    else
      c := new.cycle_id;
      m := new.committee_id;
    end if;
  else
    if tg_op = 'DELETE' then
      rid := old.report_id;
    else
      rid := new.report_id;
    end if;
    select r.cycle_id, r.committee_id into c, m from public.awareness_reports r where r.id = rid;
  end if;
  if c is not null and m is not null then
    insert into public.awareness_pings (cycle_id, committee_id) values (c, m);
    delete from public.awareness_pings where at < now() - interval '2 days';
  end if;
  return null;
end;
$$;
revoke all on function public.awareness_ping() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['awareness_entries', 'awareness_reports', 'awareness_report_sections', 'awareness_comments'] loop
    execute format('drop trigger if exists trg_awareness_ping on public.%I', t);
    execute format(
      'create trigger trg_awareness_ping after insert or update or delete on public.%I for each row execute function public.awareness_ping()',
      t
    );
  end loop;
end
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'awareness_pings'
     ) then
    alter publication supabase_realtime add table public.awareness_pings;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 8. Guards
-- ---------------------------------------------------------------------------

/** Only chair-level members curate (include, exclude, reorder); authors keep their own drafts. */
create or replace function public.guard_awareness_entry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.cycle_id <> old.cycle_id or new.committee_id <> old.committee_id or new.author_id <> old.author_id then
      raise exception 'An entry cannot move to another cycle, committee or author.';
    end if;
  end if;
  if not public.is_committee_admin() and not public.is_committee_chair_level() then
    if tg_op = 'INSERT' then
      if new.status in ('included', 'excluded') or new.exclude_reason is not null then
        raise exception 'Only the chair or secretary can include or exclude evidence.';
      end if;
    else
      if new.status in ('included', 'excluded') and new.status is distinct from old.status then
        raise exception 'Only the chair or secretary can include or exclude evidence.';
      end if;
      if old.status in ('included', 'excluded') and new.status is distinct from old.status then
        raise exception 'Only the chair or secretary can change a curated entry''s status.';
      end if;
      if new.exclude_reason is distinct from old.exclude_reason or new.sort is distinct from old.sort then
        raise exception 'Only the chair or secretary can curate evidence.';
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_awareness_entry() from public, anon, authenticated;

drop trigger if exists trg_awareness_entries_guard on public.awareness_entries;
create trigger trg_awareness_entries_guard
before insert or update on public.awareness_entries
for each row execute function public.guard_awareness_entry();

/**
 * Internal sign-off before officers see a report: it can be submitted only once
 * internal_status is 'ready', which only a chair-level member who did not prepare
 * the report can set.
 */
create or replace function public.guard_awareness_signoff()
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
    if new.internal_status = 'ready' or new.status <> 'draft' or new.deadline_override is not null then
      raise exception 'A new report starts as a draft being compiled.';
    end if;
    return new;
  end if;

  if new.internal_status = 'ready' and old.internal_status is distinct from 'ready' then
    if not public.is_committee_chair_level() then
      raise exception 'Only the chair or vice chair can approve the report for submission.';
    end if;
    if new.prepared_by = auth.uid() then
      raise exception 'The person who prepared the report cannot approve it.';
    end if;
    new.chair_approved_by := auth.uid();
    new.chair_approved_at := now();
  end if;
  if new.chair_approved_by is distinct from old.chair_approved_by and new.internal_status = old.internal_status then
    raise exception 'Approval is recorded only by approving the report.';
  end if;

  if new.status = 'submitted' and old.status is distinct from 'submitted' then
    if new.internal_status <> 'ready' then
      raise exception 'The chair must approve the report before it is submitted.';
    end if;
  end if;

  if new.deadline_override is distinct from old.deadline_override then
    raise exception 'Only SC officers can extend a deadline.';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_awareness_signoff() from public, anon, authenticated;

drop trigger if exists trg_awareness_reports_signoff on public.awareness_reports;
create trigger trg_awareness_reports_signoff
before insert or update on public.awareness_reports
for each row execute function public.guard_awareness_signoff();

-- Existing reports created before sign-off existed keep working: anything already
-- submitted, returned or accepted counts as approved.
update public.awareness_reports
set internal_status = 'ready'
where status in ('submitted', 'returned', 'accepted') and internal_status = 'compiling';

-- ---------------------------------------------------------------------------
-- 9. RLS
-- ---------------------------------------------------------------------------

alter table public.awareness_entries enable row level security;
alter table public.awareness_entry_members enable row level security;
alter table public.awareness_report_sections enable row level security;
alter table public.awareness_comments enable row level security;
alter table public.awareness_report_versions enable row level security;

-- Members now work on the report together, so the whole committee reads it.
drop policy if exists "committee members read awareness reports" on public.awareness_reports;
create policy "committee members read awareness reports"
on public.awareness_reports for select
to authenticated
using (committee_id = public.current_user_committee_id() and public.is_active_member());

drop policy if exists "committee members start awareness report" on public.awareness_reports;
create policy "committee members start awareness report"
on public.awareness_reports for insert
to authenticated
with check (
  committee_id = public.current_user_committee_id()
  and public.is_active_member()
  and status = 'draft'
);

-- The chair or vice chair signs off; vice chairs are not committee admins, so they need this.
drop policy if exists "chair level update open awareness reports" on public.awareness_reports;
create policy "chair level update open awareness reports"
on public.awareness_reports for update
to authenticated
using (
  committee_id = public.current_user_committee_id()
  and public.is_committee_chair_level()
  and status in ('draft', 'returned')
)
with check (
  committee_id = public.current_user_committee_id()
  and public.is_committee_chair_level()
  and status in ('draft', 'returned', 'submitted')
);

-- The secretary keeps compiling a returned report (sending it back to the chair), so a
-- returned report may stay returned while the chair or secretary work on it.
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
  and status in ('draft', 'returned', 'submitted')
);

-- entries
drop policy if exists "awareness entries read" on public.awareness_entries;
create policy "awareness entries read"
on public.awareness_entries for select
to authenticated
using (
  (committee_id = public.current_user_committee_id() and public.is_active_member())
  or (public.is_sc_officer() and public.awareness_visible_to_officers(cycle_id, committee_id))
);

drop policy if exists "awareness entries insert own" on public.awareness_entries;
create policy "awareness entries insert own"
on public.awareness_entries for insert
to authenticated
with check (
  author_id = auth.uid()
  and committee_id = public.current_user_committee_id()
  and public.is_active_member()
  and public.awareness_editable(cycle_id, committee_id)
);

drop policy if exists "awareness entries update" on public.awareness_entries;
create policy "awareness entries update"
on public.awareness_entries for update
to authenticated
using (
  committee_id = public.current_user_committee_id()
  and (author_id = auth.uid() or public.is_committee_admin() or public.is_committee_chair_level())
  and public.awareness_editable(cycle_id, committee_id)
)
with check (
  committee_id = public.current_user_committee_id()
  and public.awareness_editable(cycle_id, committee_id)
);

drop policy if exists "awareness entries delete" on public.awareness_entries;
create policy "awareness entries delete"
on public.awareness_entries for delete
to authenticated
using (
  committee_id = public.current_user_committee_id()
  and (author_id = auth.uid() or public.is_committee_admin())
  and status in ('draft', 'ready', 'excluded')
  and public.awareness_editable(cycle_id, committee_id)
);

-- tags
drop policy if exists "awareness tags read" on public.awareness_entry_members;
create policy "awareness tags read"
on public.awareness_entry_members for select
to authenticated
using (exists (select 1 from public.awareness_entries e where e.id = entry_id));

drop policy if exists "awareness tags write" on public.awareness_entry_members;
create policy "awareness tags write"
on public.awareness_entry_members for insert
to authenticated
with check (
  exists (
    select 1 from public.awareness_entries e
    where e.id = entry_id
      and public.is_committee_member(awareness_entry_members.profile_id, e.committee_id)
      and e.committee_id = public.current_user_committee_id()
      and (e.author_id = auth.uid() or public.is_committee_admin())
      and public.awareness_editable(e.cycle_id, e.committee_id)
  )
);

drop policy if exists "awareness tags answer own" on public.awareness_entry_members;
create policy "awareness tags answer own"
on public.awareness_entry_members for update
to authenticated
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

drop policy if exists "awareness tags remove" on public.awareness_entry_members;
create policy "awareness tags remove"
on public.awareness_entry_members for delete
to authenticated
using (
  exists (
    select 1 from public.awareness_entries e
    where e.id = entry_id
      and e.committee_id = public.current_user_committee_id()
      and (e.author_id = auth.uid() or public.is_committee_admin())
      and public.awareness_editable(e.cycle_id, e.committee_id)
  )
);

-- sections: the whole committee edits while the report is open; officers read once it reaches them
drop policy if exists "awareness sections read" on public.awareness_report_sections;
create policy "awareness sections read"
on public.awareness_report_sections for select
to authenticated
using (
  exists (
    select 1 from public.awareness_reports r
    where r.id = report_id
      and (
        (r.committee_id = public.current_user_committee_id() and public.is_active_member())
        or (public.is_sc_officer() and r.status in ('submitted', 'returned', 'accepted'))
      )
  )
);

drop policy if exists "awareness sections write" on public.awareness_report_sections;
create policy "awareness sections write"
on public.awareness_report_sections for all
to authenticated
using (
  exists (
    select 1 from public.awareness_reports r
    where r.id = report_id
      and r.committee_id = public.current_user_committee_id()
      and public.is_active_member()
      and r.status in ('draft', 'returned')
  )
)
with check (
  exists (
    select 1 from public.awareness_reports r
    where r.id = report_id
      and r.committee_id = public.current_user_committee_id()
      and public.is_active_member()
      and r.status in ('draft', 'returned')
  )
);

-- comments: the committee, plus officers once the report reaches them
drop policy if exists "awareness comments read" on public.awareness_comments;
create policy "awareness comments read"
on public.awareness_comments for select
to authenticated
using (
  exists (
    select 1 from public.awareness_reports r
    where r.id = report_id
      and (
        (r.committee_id = public.current_user_committee_id() and public.is_active_member())
        or (public.is_sc_officer() and r.status in ('submitted', 'returned', 'accepted'))
      )
  )
);

drop policy if exists "awareness comments insert" on public.awareness_comments;
create policy "awareness comments insert"
on public.awareness_comments for insert
to authenticated
with check (
  author_id = auth.uid()
  and exists (
    select 1 from public.awareness_reports r
    where r.id = report_id
      and (
        (r.committee_id = public.current_user_committee_id() and public.is_active_member() and not from_officer)
        or (public.is_sc_officer() and r.status in ('submitted', 'returned', 'accepted') and from_officer)
      )
  )
);

drop policy if exists "awareness comments update" on public.awareness_comments;
create policy "awareness comments update"
on public.awareness_comments for update
to authenticated
using (
  author_id = auth.uid()
  or exists (
    select 1 from public.awareness_reports r
    where r.id = report_id
      and (
        (r.committee_id = public.current_user_committee_id() and public.is_active_member())
        or public.is_sc_officer()
      )
  )
)
with check (true);

-- versions: read like the report; written by the server on submit and return
drop policy if exists "awareness versions read" on public.awareness_report_versions;
create policy "awareness versions read"
on public.awareness_report_versions for select
to authenticated
using (
  exists (
    select 1 from public.awareness_reports r
    where r.id = report_id
      and (
        (r.committee_id = public.current_user_committee_id() and public.is_active_member())
        or public.is_sc_officer()
      )
  )
);

drop policy if exists "awareness versions insert" on public.awareness_report_versions;
create policy "awareness versions insert"
on public.awareness_report_versions for insert
to authenticated
with check (
  created_by = auth.uid()
  and exists (
    select 1 from public.awareness_reports r
    where r.id = report_id
      and ((r.committee_id = public.current_user_committee_id() and public.is_active_member()) or public.is_sc_officer())
  )
);

/** Comments: anyone in the conversation may resolve one, but only the author edits its words. */
create or replace function public.guard_awareness_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.author_id <> old.author_id or new.report_id <> old.report_id or new.from_officer <> old.from_officer then
    raise exception 'A comment cannot change its author or report.';
  end if;
  if old.author_id <> auth.uid() and (new.body <> old.body or new.mentions <> old.mentions) then
    raise exception 'Only the author can edit a comment.';
  end if;
  if new.resolved_at is distinct from old.resolved_at then
    new.resolved_by := case when new.resolved_at is null then null else auth.uid() end;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_awareness_comment() from public, anon, authenticated;

drop trigger if exists trg_awareness_comments_guard on public.awareness_comments;
create trigger trg_awareness_comments_guard
before update on public.awareness_comments
for each row execute function public.guard_awareness_comment();

-- ---------------------------------------------------------------------------
-- 10. Progress for the officer tracker (counts only; no draft content)
-- ---------------------------------------------------------------------------

create or replace function public.awareness_progress(p_cycle uuid)
returns table (
  committee_id uuid,
  committee_name text,
  report_id uuid,
  status text,
  internal_status text,
  entries int,
  ready_entries int,
  images int,
  contributors int,
  sections_done int,
  sections_total int,
  open_comments int,
  last_activity_at timestamptz,
  submitted_at timestamptz,
  deadline timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id,
    c.name,
    r.id,
    coalesce(r.status::text, 'missing'),
    coalesce(r.internal_status, 'compiling'),
    (select count(*)::int from public.awareness_entries e where e.cycle_id = p_cycle and e.committee_id = c.id),
    (select count(*)::int from public.awareness_entries e where e.cycle_id = p_cycle and e.committee_id = c.id and e.status in ('ready', 'included')),
    (select count(*)::int from public.documents d join public.awareness_entries e on e.id = d.entity_id
       where d.entity_type = 'awareness_entry' and d.deleted_at is null and e.cycle_id = p_cycle and e.committee_id = c.id),
    (select count(distinct x.pid)::int from (
       select e.author_id as pid from public.awareness_entries e where e.cycle_id = p_cycle and e.committee_id = c.id
       union
       select t.profile_id from public.awareness_entry_members t join public.awareness_entries e on e.id = t.entry_id
         where e.cycle_id = p_cycle and e.committee_id = c.id and coalesce(t.confirmed, true)
     ) x),
    -- Required sections only: written ones count when they have text, evidence ones
    -- when the committee has evidence of that kind ready for the report.
    (select count(*)::int from public.awareness_report_sections s
       where s.report_id = r.id and s.required
         and (s.complete or exists (
           select 1 from public.awareness_entries e
           where e.cycle_id = p_cycle and e.committee_id = c.id and e.status in ('ready', 'included')
             and e.kind = case s.source when 'team' then 'team_activity' when 'promo' then 'promo_post'
                                        when 'individual' then 'individual_outreach' end
         ))),
    (select count(*)::int from public.awareness_report_sections s where s.report_id = r.id and s.required),
    (select count(*)::int from public.awareness_comments m where m.report_id = r.id and m.resolved_at is null),
    greatest(
      r.updated_at,
      (select max(e.updated_at) from public.awareness_entries e where e.cycle_id = p_cycle and e.committee_id = c.id),
      (select max(s.updated_at) from public.awareness_report_sections s where s.report_id = r.id)
    ),
    r.submitted_at,
    coalesce(r.deadline_override, (select y.deadline from public.awareness_cycles y where y.id = p_cycle))
  from public.committees c
  left join public.awareness_reports r on r.committee_id = c.id and r.cycle_id = p_cycle
  -- Committees that can take part: active, with members on the roster (or already a report).
  -- is_placeholder only marks approximate map data, so it is not a filter here.
  where coalesce(c.status::text, 'active') = 'active'
    and coalesce(c.is_active, true)
    and (r.id is not null or exists (
      select 1 from public.profiles p where p.committee_id = c.id and p.membership_status = 'active'
    ))
    -- auth.uid() is null only for the service role (the reminder cron).
    and (auth.uid() is null or public.is_sc_officer() or c.id = public.current_user_committee_id())
  order by c.name
$$;
alter function public.awareness_progress(uuid) set row_security = off;
revoke all on function public.awareness_progress(uuid) from public, anon;
grant execute on function public.awareness_progress(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 11. Housekeeping
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['awareness_entries', 'awareness_report_sections', 'awareness_comments', 'documents'] loop
    execute format('drop trigger if exists trg_%1$s_updated on public.%1$I', t);
    execute format('create trigger trg_%1$s_updated before update on public.%1$I for each row execute function public.touch_updated_at()', t);
  end loop;
end
$$;

-- Governed records join the audit trail (20261221120000_audit_trail.sql).
do $$
declare t text;
begin
  if to_regprocedure('public.audit_row_change()') is null then
    return;
  end if;
  foreach t in array array['awareness_entries', 'awareness_entry_members', 'documents', 'awareness_report_versions'] loop
    execute format('drop trigger if exists trg_audit_%1$s on public.%1$I', t);
    execute format(
      'create trigger trg_audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.audit_row_change()',
      t
    );
  end loop;
end
$$;
