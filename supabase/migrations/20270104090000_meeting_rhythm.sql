-- Regular meetings. Every committee sets when it meets; SCOS puts the meetings in the calendar,
-- asks afterwards whether each one took place, and keeps asking for its minutes until they are out.

-- 1. When a committee meets ---------------------------------------------------
create table public.committee_meeting_plans (
  committee_id uuid primary key references public.committees (id) on delete cascade,
  every text not null default 'monthly' check (every in ('monthly', 'fortnightly', 'weekly')),
  -- Monthly: "the second Saturday" (nth and weekday) or "the 15th" (month_day). Otherwise: the weekday.
  by_date boolean not null default false,
  nth smallint check (nth in (1, 2, 3, 4, -1)),
  weekday smallint check (weekday between 0 and 6),
  month_day smallint check (month_day between 1 and 31),
  starts_on date not null default current_date,
  start_time time not null,
  duration_minutes smallint not null default 90 check (duration_minutes between 15 and 480),
  timezone text not null default 'Africa/Accra' check (char_length(timezone) between 1 and 64),
  title text not null default 'Monthly committee meeting' check (char_length(btrim(title)) between 3 and 160),
  provider text not null default 'in_person' check (provider in ('in_person', 'link')),
  location text check (char_length(location) <= 200),
  join_url text check (join_url ~* '^https://\S+$' and char_length(join_url) <= 500),
  chair_id uuid references public.profiles (id) on delete set null,
  secretary_id uuid references public.profiles (id) on delete set null,
  agenda text[] not null default '{}' check (cardinality(agenda) <= 30),
  -- What each month's meeting is about, by month: {"2027-02": "Plan the Awareness Month"}.
  topics jsonb not null default '{}'::jsonb check (jsonb_typeof(topics) = 'object' and pg_column_size(topics) < 8000),
  updated_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (case when by_date then every = 'monthly' and month_day is not null else weekday is not null and (every <> 'monthly' or nth is not null) end),
  check (case when provider = 'link' then join_url is not null else char_length(btrim(coalesce(location, ''))) > 0 end)
);
create index committee_meeting_plans_chair_idx on public.committee_meeting_plans (chair_id);
create index committee_meeting_plans_secretary_idx on public.committee_meeting_plans (secretary_id);
create index committee_meeting_plans_updated_by_idx on public.committee_meeting_plans (updated_by);

alter table public.committee_meeting_plans enable row level security;
revoke all on public.committee_meeting_plans from public, anon, authenticated;
grant select, insert, update on public.committee_meeting_plans to authenticated;
grant all on public.committee_meeting_plans to service_role;
create policy "meeting plans read" on public.committee_meeting_plans for select to authenticated using (
  (select public.is_sc_officer()) or (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()))
);
create policy "meeting plans set" on public.committee_meeting_plans for insert to authenticated with check (
  committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin())
);
create policy "meeting plans change" on public.committee_meeting_plans for update to authenticated
  using (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
  with check (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()));

create or replace function public.guard_meeting_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  if exists (
    select 1 from unnest(array[new.chair_id, new.secretary_id]) x(id)
    where x.id is not null and not exists (select 1 from public.profiles p where p.id = x.id and p.committee_id = new.committee_id)
  ) then
    raise exception 'Choose people from your own committee.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function public.guard_meeting_plan() from public, anon, authenticated;
create trigger trg_guard_meeting_plan before insert or update on public.committee_meeting_plans for each row execute function public.guard_meeting_plan();
create trigger trg_meeting_plans_updated before update on public.committee_meeting_plans for each row execute function public.touch_updated_at();

-- The committee is the record here, so the general audit trigger (which expects an id) is not used.
create or replace function public.audit_meeting_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (actor_id, committee_id, action, entity_type, entity_id, subject_id, source, meta)
  values (auth.uid(), new.committee_id, case when tg_op = 'INSERT' then 'meeting_plan.set' else 'meeting_plan.changed' end,
    'meeting_plan', new.committee_id, null, case when auth.uid() is null then 'system' else 'db' end,
    jsonb_build_object('title', new.title, 'every', new.every, 'by_date', new.by_date, 'nth', new.nth, 'weekday', new.weekday,
      'month_day', new.month_day, 'start_time', to_char(new.start_time, 'HH24:MI'), 'timezone', new.timezone));
  return null;
end $$;
revoke all on function public.audit_meeting_plan() from public, anon, authenticated;
create trigger trg_audit_meeting_plan after insert or update on public.committee_meeting_plans for each row execute function public.audit_meeting_plan();

-- 2. Meetings that come from the schedule, and meetings that never took place --
alter table public.meetings
  add column plan_date date,
  add column did_not_happen boolean not null default false,
  add constraint meetings_not_held_has_reason check (not did_not_happen or (status = 'cancelled' and char_length(btrim(coalesce(cancelled_reason, ''))) >= 3));
comment on column public.meetings.plan_date is 'The date the regular schedule gave this meeting. Kept when it is moved or cancelled, so it is never made twice.';
create unique index meetings_one_per_plan_date on public.meetings (committee_id, plan_date) where plan_date is not null;

alter table public.events add column reminder_sent_at timestamptz;

-- A meeting held without check-in can be recorded as held, but only once its time has come.
create or replace function public.meeting_status_allowed(p_from text, p_to text) returns boolean
language sql immutable as $$
  select p_from = p_to or (p_from, p_to) in (
    ('draft', 'scheduled'), ('draft', 'cancelled'),
    ('scheduled', 'draft'), ('scheduled', 'open'), ('scheduled', 'completed'), ('scheduled', 'cancelled'),
    ('open', 'live'), ('open', 'completed'), ('open', 'cancelled'),
    ('live', 'completed')
  )
$$;

create or replace function public.guard_meeting_held() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status = 'scheduled' and new.status = 'completed' and (new.closed_at is null or new.scheduled_at > now()) then
    raise exception 'A meeting can only be recorded as held after it has started' using errcode = 'check_violation';
  end if;
  if new.did_not_happen and not old.did_not_happen and new.scheduled_at > now() then
    raise exception 'This meeting has not been due yet. Cancel it instead' using errcode = 'check_violation';
  end if;
  return new;
end $$;
-- Named to run after trg_meetings_lifecycle, which settles the status.
create trigger trg_meetings_zz_held before update on public.meetings for each row execute function public.guard_meeting_held();

-- 3. Who has been reminded -----------------------------------------------------
create table public.meeting_chases (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  stage text not null check (stage in ('start', 'confirm', 'minutes', 'sign')),
  last_at timestamptz not null default now(),
  times smallint not null default 1,
  primary key (meeting_id, stage)
);
alter table public.meeting_chases enable row level security;
revoke all on public.meeting_chases from public, anon, authenticated;
grant all on public.meeting_chases to service_role;

/** Every meeting still waiting for something, and since when. For the server's reminder job only. */
create or replace function public.meetings_to_chase()
returns table (meeting_id uuid, committee_id uuid, title text, timezone text, stage text, since timestamptz, scheduled_at timestamptz,
  chair_id uuid, secretary_id uuid, prepared_by uuid, last_at timestamptz, times smallint)
language sql stable security definer set search_path = public as $$
  with waiting as (
    select m.*, n.prepared_by, n.submitted_at,
      case when m.status in ('scheduled', 'open') then 'confirm' when n.status = 'submitted' then 'sign' else 'minutes' end as stage
    from public.meetings m
    join public.committees c on c.id = m.committee_id and c.is_active
    left join public.meeting_minutes n on n.meeting_id = m.id
    where (m.status in ('scheduled', 'open') and coalesce(m.ends_at, m.scheduled_at + interval '90 minutes') < now())
       or (m.status = 'completed' and coalesce(n.status, 'draft') <> 'published')
  )
  select w.id, w.committee_id, w.title, w.timezone, w.stage,
    case w.stage when 'sign' then w.submitted_at else coalesce(w.ends_at, w.scheduled_at + interval '90 minutes') end,
    w.scheduled_at, w.chair_id, w.secretary_id, w.prepared_by, x.last_at, x.times
  from waiting w left join public.meeting_chases x on x.meeting_id = w.id and x.stage = w.stage
  order by w.scheduled_at
$$;
revoke all on function public.meetings_to_chase() from public, anon, authenticated;
grant execute on function public.meetings_to_chase() to service_role;

-- 4. How each committee is keeping up -------------------------------------------
create or replace function public.meeting_rhythm()
returns table (committee_id uuid, name text, slug text, country text, members bigint, has_plan boolean, last_held_at timestamptz, next_at timestamptz,
  held_this_month bigint, not_held bigint, to_confirm bigint, minutes_owed bigint, owed_since timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.slug, c.country,
    (select count(*) from public.profiles p where p.committee_id = c.id and p.membership_status = 'active' and p.platform_role is distinct from 'officer'),
    exists (select 1 from public.committee_meeting_plans x where x.committee_id = c.id),
    -- A meeting held ahead of its planned time counts from when it was held.
    max(least(m.scheduled_at, coalesce(m.closed_at, now()))) filter (where m.status = 'completed'),
    min(m.scheduled_at) filter (where m.status = 'scheduled' and m.scheduled_at > now()),
    count(m.id) filter (where m.status = 'completed' and m.scheduled_at >= date_trunc('month', now())),
    count(m.id) filter (where m.did_not_happen and m.scheduled_at::date between c.semester_start and c.semester_end),
    count(m.id) filter (where m.status in ('scheduled', 'open') and coalesce(m.ends_at, m.scheduled_at + interval '90 minutes') < now()),
    count(m.id) filter (where m.status = 'completed' and coalesce(n.status, 'draft') <> 'published'),
    min(m.scheduled_at) filter (where m.status = 'completed' and coalesce(n.status, 'draft') <> 'published')
  from public.committees c
  left join public.meetings m on m.committee_id = c.id
  left join public.meeting_minutes n on n.meeting_id = m.id
  where c.is_active and auth.uid() is not null
    and (public.is_sc_officer() or (c.id = public.current_user_committee_id() and public.is_committee_admin()))
  group by c.id
  order by c.name
$$;
revoke all on function public.meeting_rhythm() from public, anon;
grant execute on function public.meeting_rhythm() to authenticated, service_role;
