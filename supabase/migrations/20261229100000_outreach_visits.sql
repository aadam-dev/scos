-- Visits, the people met on them, and what happened next.
-- These are people without an account, some of them young, so: they must have agreed, few can see them, and the audit trail never copies their details.

create table if not exists public.outreach_visits (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  kind text not null default 'school' check (kind in ('school', 'university', 'mosque', 'hospital', 'community', 'street', 'other')),
  place text check (char_length(place) <= 160),
  visited_on date not null,
  notes text check (char_length(notes) <= 2000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, committee_id)
);

create table if not exists public.outreach_contacts (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  visit_id uuid not null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text check (char_length(phone) <= 40),
  email text check (char_length(email) <= 200),
  kind text not null default 'student' check (kind in ('student', 'parent', 'teacher', 'community', 'other')),
  interest text check (char_length(interest) <= 300),
  notes text check (char_length(notes) <= 1000),
  status text not null default 'new' check (status in ('new', 'contacted', 'interested', 'joined', 'closed')),
  assigned_to uuid references public.profiles (id) on delete set null,
  next_on date,
  last_contacted_at timestamptz,
  agreed boolean not null check (agreed),
  under_18 boolean not null default false,
  guardian_agreed boolean not null default false,
  collected_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint outreach_contact_visit foreign key (visit_id, committee_id) references public.outreach_visits (id, committee_id) on delete restrict,
  constraint outreach_guardian check (not under_18 or guardian_agreed)
);

create table if not exists public.outreach_follow_ups (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.outreach_contacts (id) on delete cascade,
  status text not null check (status in ('new', 'contacted', 'interested', 'joined', 'closed')),
  note text check (char_length(note) <= 1000),
  next_on date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists outreach_visits_committee_idx on public.outreach_visits (committee_id, visited_on desc);
create index if not exists outreach_contacts_committee_idx on public.outreach_contacts (committee_id, status, next_on);
create index if not exists outreach_contacts_visit_idx on public.outreach_contacts (visit_id);
create index if not exists outreach_contacts_assigned_idx on public.outreach_contacts (assigned_to) where status not in ('joined', 'closed');
create index if not exists outreach_follow_ups_contact_idx on public.outreach_follow_ups (contact_id, created_at desc);

/** Chair, secretary, or the person in the outreach position. */
create or replace function public.is_outreach_lead()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.membership_status = 'active' and p.committee_id is not null
    and (p.role in ('chair', 'secretary') or p.position = 'outreach'))
$$;
revoke all on function public.is_outreach_lead() from public, anon;
grant execute on function public.is_outreach_lead() to authenticated, service_role;

create or replace function public.guard_outreach_contact()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.committee_id is distinct from old.committee_id or (new.collected_by is distinct from old.collected_by and new.collected_by is not null) then
      raise exception 'A person stays with the committee and member that met them.';
    end if;
    new.updated_at := now();
  end if;
  if new.assigned_to is not null and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
    if auth.uid() is not null and new.assigned_to <> auth.uid() and not public.is_outreach_lead() then
      raise exception 'Only the chair, secretary or outreach lead gives a follow-up to someone else.';
    end if;
    if not exists (select 1 from public.profiles p where p.id = new.assigned_to and p.committee_id = new.committee_id and p.membership_status = 'active') then
      raise exception 'Choose an active member of this committee.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_outreach_contact on public.outreach_contacts;
create trigger trg_guard_outreach_contact before insert or update on public.outreach_contacts for each row execute function public.guard_outreach_contact();

create or replace function public.guard_outreach_visit()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.committee_id is distinct from old.committee_id or (new.created_by is distinct from old.created_by and new.created_by is not null) then
      raise exception 'A visit stays with the committee that made it.';
    end if;
    new.updated_at := now();
  end if;
  if new.visited_on > current_date + 1 then
    raise exception 'Record a visit once it has happened.';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_outreach_visit on public.outreach_visits;
create trigger trg_guard_outreach_visit before insert or update on public.outreach_visits for each row execute function public.guard_outreach_visit();

-- A follow-up is the record of what happened; the person's row shows the latest.
create or replace function public.apply_outreach_follow_up()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.outreach_contacts set status = new.status, last_contacted_at = new.created_at,
    next_on = case when new.status in ('joined', 'closed') then null else new.next_on end
  where id = new.contact_id;
  return null;
end $$;
drop trigger if exists trg_apply_outreach_follow_up on public.outreach_follow_ups;
create trigger trg_apply_outreach_follow_up after insert on public.outreach_follow_ups for each row execute function public.apply_outreach_follow_up();

-- The audit trail cannot be edited, so a person's name or number must never reach it: it says what was done, and at which visit.
create or replace function public.audit_outreach()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_visit text;
  v_changes jsonb := '{}'::jsonb;
  k text;
begin
  if tg_table_name = 'outreach_visits' then
    v_visit := r ->> 'title';
  else
    select title into v_visit from public.outreach_visits where id = (r ->> 'visit_id')::uuid;
  end if;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(r) loop
      if k in ('status', 'next_on', 'assigned_to', 'title', 'place', 'visited_on') and (o -> k) is distinct from (r -> k) then
        v_changes := v_changes || jsonb_build_object(case k when 'status' then 'follow_up' else k end, jsonb_build_object('from', o -> k, 'to', r -> k));
      elsif k in ('full_name', 'phone', 'email', 'interest', 'notes', 'kind') and (o -> k) is distinct from (r -> k) then
        v_changes := v_changes || jsonb_build_object('details', jsonb_build_object('from', 'old', 'to', 'new'));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then return null; end if;
  end if;
  insert into public.audit_log (actor_id, committee_id, action, entity_type, entity_id, subject_id, source, meta)
  values (auth.uid(), (r ->> 'committee_id')::uuid, case tg_op when 'INSERT' then 'create' when 'DELETE' then 'delete' else 'update' end,
    tg_table_name, (r ->> 'id')::uuid, coalesce(r ->> 'collected_by', r ->> 'created_by')::uuid, case when auth.uid() is null then 'system' else 'db' end,
    jsonb_strip_nulls(jsonb_build_object('title', v_visit, 'changes', nullif(v_changes, '{}'::jsonb))));
  return null;
end $$;
drop trigger if exists trg_audit_outreach_visits on public.outreach_visits;
create trigger trg_audit_outreach_visits after insert or update or delete on public.outreach_visits for each row execute function public.audit_outreach();
drop trigger if exists trg_audit_outreach_contacts on public.outreach_contacts;
create trigger trg_audit_outreach_contacts after insert or update or delete on public.outreach_contacts for each row execute function public.audit_outreach();

revoke all on function public.guard_outreach_contact(), public.guard_outreach_visit(), public.apply_outreach_follow_up(), public.audit_outreach() from public, anon, authenticated;

alter table public.outreach_visits enable row level security;
alter table public.outreach_contacts enable row level security;
alter table public.outreach_follow_ups enable row level security;
revoke all on public.outreach_visits, public.outreach_contacts, public.outreach_follow_ups from anon, authenticated;
grant select, insert, update, delete on public.outreach_visits, public.outreach_contacts to authenticated;
grant select, insert on public.outreach_follow_ups to authenticated;
grant all on public.outreach_visits, public.outreach_contacts, public.outreach_follow_ups to service_role;

drop policy if exists "members read visits" on public.outreach_visits;
create policy "members read visits" on public.outreach_visits for select to authenticated
  using (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()));
drop policy if exists "members record visits" on public.outreach_visits;
create policy "members record visits" on public.outreach_visits for insert to authenticated
  with check (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()) and created_by = (select auth.uid()));
drop policy if exists "own or lead change visits" on public.outreach_visits;
create policy "own or lead change visits" on public.outreach_visits for update to authenticated
  using (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()) and (created_by = (select auth.uid()) or (select public.is_outreach_lead())))
  with check (committee_id = (select public.current_user_committee_id()));
drop policy if exists "own or lead remove visits" on public.outreach_visits;
create policy "own or lead remove visits" on public.outreach_visits for delete to authenticated
  using (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()) and (created_by = (select auth.uid()) or (select public.is_outreach_lead())));

-- The people: whoever met them, whoever follows them up, and those who run outreach. Not the rest of the committee, and not the officers.
drop policy if exists "read people met" on public.outreach_contacts;
create policy "read people met" on public.outreach_contacts for select to authenticated
  using (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member())
    and (collected_by = (select auth.uid()) or assigned_to = (select auth.uid()) or (select public.is_outreach_lead())));
drop policy if exists "add people met" on public.outreach_contacts;
create policy "add people met" on public.outreach_contacts for insert to authenticated
  with check (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()) and collected_by = (select auth.uid()));
drop policy if exists "change people met" on public.outreach_contacts;
create policy "change people met" on public.outreach_contacts for update to authenticated
  using (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member())
    and (collected_by = (select auth.uid()) or assigned_to = (select auth.uid()) or (select public.is_outreach_lead())))
  with check (committee_id = (select public.current_user_committee_id()));
drop policy if exists "remove people met" on public.outreach_contacts;
create policy "remove people met" on public.outreach_contacts for delete to authenticated
  using (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member())
    and (collected_by = (select auth.uid()) or (select public.is_outreach_lead())));

drop policy if exists "read follow-ups" on public.outreach_follow_ups;
create policy "read follow-ups" on public.outreach_follow_ups for select to authenticated
  using (exists (select 1 from public.outreach_contacts c where c.id = contact_id));
drop policy if exists "add follow-ups" on public.outreach_follow_ups;
create policy "add follow-ups" on public.outreach_follow_ups for insert to authenticated
  with check (created_by = (select auth.uid()) and exists (select 1 from public.outreach_contacts c where c.id = contact_id));

/** Numbers only, so every member sees what a visit led to without seeing who. */
create or replace function public.outreach_tallies()
returns table (visit_id uuid, people bigint, waiting bigint, joined bigint)
language sql stable security definer set search_path = public as $$
  select c.visit_id, count(*), count(*) filter (where c.status in ('new', 'contacted', 'interested')), count(*) filter (where c.status = 'joined')
  from public.outreach_contacts c where c.committee_id = public.current_user_committee_id() and public.is_active_member() group by 1
$$;
revoke all on function public.outreach_tallies() from public, anon;
grant execute on function public.outreach_tallies() to authenticated;
