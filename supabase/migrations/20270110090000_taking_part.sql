-- Who is taking part, who is slipping and who has fallen away. One set of rules, here only, so Home,
-- the chair's list, the officers' desk, the Monday note and the report pack can't disagree.
--   Fallen away: missed the last 3 meetings that count, and no service for more than 45 days.
--   Slipping:    missed the last 2, or below 60% this semester once 3 meetings have counted.
--   Not judged:  away until a date, joined in the last 30 days, or nothing to go on yet.
-- An excused absence never counts, and neither does a meeting held while someone was away.

create table if not exists public.member_away (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  committee_id uuid not null references public.committees (id) on delete cascade,
  from_on date not null default current_date,
  until_on date not null,
  reason text check (char_length(reason) <= 300),
  set_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (until_on >= from_on and until_on <= from_on + 190)
);
create index if not exists idx_member_away_person on public.member_away (profile_id, until_on desc);

create table if not exists public.member_contacts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  committee_id uuid not null references public.committees (id) on delete cascade,
  note text check (char_length(note) <= 300),
  contacted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_member_contacts_person on public.member_contacts (profile_id, created_at desc);

-- Read through the functions below only: a reason for being away can be private, and officers never get it.
alter table public.member_away enable row level security;
alter table public.member_contacts enable row level security;
revoke all on public.member_away, public.member_contacts from public, anon, authenticated;

create or replace function public.member_standing(p_committee uuid default null, p_person uuid default null)
returns table (profile_id uuid, full_name text, committee_id uuid, status text, missed_in_a_row int, meetings_counted int, meetings_came int,
  last_came_on date, last_service_on date, away_until date, away_reason text, contacted_at timestamptz, contacted_by text, contact_note text)
language sql stable security definer set search_path = public as $$
  with people as (
    select p.id, p.full_name, p.committee_id, p.joined_date, c.semester_start, c.semester_end
    from public.profiles p join public.committees c on c.id = p.committee_id and c.is_active
    where p.membership_status = 'active' and p.platform_role is distinct from 'officer'
      and (p_committee is null or p.committee_id = p_committee) and (p_person is null or p.id = p_person)
  ),
  marks as (
    select p.id, m.scheduled_at::date as day, a.status = 'present' as came,
      m.scheduled_at::date between p.semester_start and p.semester_end as this_semester,
      row_number() over (partition by p.id order by m.scheduled_at desc, m.id) as n
    from people p
    join public.attendance a on a.member_id = p.id and a.status <> 'excused'
    join public.meetings m on m.id = a.meeting_id and m.committee_id = p.committee_id and m.status = 'completed'
    where m.scheduled_at > now() - interval '200 days'
      and (p.joined_date is null or m.scheduled_at::date >= p.joined_date)
      and not exists (select 1 from public.member_away w where w.profile_id = p.id and m.scheduled_at::date between w.from_on and w.until_on)
  ),
  counted as (
    select id, coalesce(min(n) filter (where came) - 1, count(*))::int as missed,
      count(*) filter (where this_semester)::int as expected, count(*) filter (where this_semester and came)::int as present,
      max(day) filter (where came) as last_came
    from marks group by id
  ),
  served as (
    select ap.member_id as id, max(a.date) as last_on
    from public.activity_participants ap join public.activities a on a.id = ap.activity_id
    where ap.member_id in (select id from people) and a.date <= current_date group by 1
  )
  select p.id, p.full_name, p.committee_id,
    case
      when w.until_on is not null then 'away'
      when p.joined_date > current_date - 30 then 'new'
      when c.id is null and (s.last_on is null or s.last_on < current_date - 45) then 'unknown'
      when c.missed >= 3 and (s.last_on is null or s.last_on < current_date - 45) then 'fallen'
      when c.missed >= 2 or (c.expected >= 3 and c.present * 100 < c.expected * 60) then 'slipping'
      else 'taking_part'
    end,
    coalesce(c.missed, 0), coalesce(c.expected, 0), coalesce(c.present, 0), c.last_came, s.last_on, w.until_on, w.reason, k.created_at, k.by_name, k.note
  from people p
  left join counted c on c.id = p.id
  left join served s on s.id = p.id
  left join lateral (select x.until_on, x.reason from public.member_away x where x.profile_id = p.id and x.committee_id = p.committee_id and current_date between x.from_on and x.until_on order by x.until_on desc limit 1) w on true
  left join lateral (select x.created_at, x.note, b.full_name as by_name from public.member_contacts x left join public.profiles b on b.id = x.contacted_by where x.profile_id = p.id and x.committee_id = p.committee_id order by x.created_at desc limit 1) k on true
$$;
revoke all on function public.member_standing(uuid, uuid) from public, anon, authenticated;
grant execute on function public.member_standing(uuid, uuid) to service_role;

-- My own, for anyone signed in.
create or replace function public.my_standing()
returns table (status text, missed_in_a_row int, meetings_counted int, meetings_came int, last_came_on date, last_service_on date, away_until date, away_reason text)
language sql stable security definer set search_path = public as $$
  select status, missed_in_a_row, meetings_counted, meetings_came, last_came_on, last_service_on, away_until, away_reason
  from public.member_standing(public.current_user_committee_id(), auth.uid()) where auth.uid() is not null
$$;

-- One committee, by name: for its chair and secretary, and for SC Officers, who don't get the private notes.
create or replace function public.people_standing(p_committee uuid)
returns table (profile_id uuid, full_name text, status text, missed_in_a_row int, meetings_counted int, meetings_came int,
  last_came_on date, last_service_on date, away_until date, away_reason text, contacted_at timestamptz, contacted_by text, contact_note text)
language sql stable security definer set search_path = public as $$
  with me as (select public.is_sc_officer() as officer, public.is_committee_admin() and public.current_user_committee_id() = p_committee as leads)
  select s.profile_id, s.full_name, s.status, s.missed_in_a_row, s.meetings_counted, s.meetings_came, s.last_came_on, s.last_service_on, s.away_until,
    case when me.leads then s.away_reason end, s.contacted_at, s.contacted_by, case when me.leads then s.contact_note end
  from me, lateral public.member_standing(p_committee, null) s
  where p_committee is not null and (me.officer or me.leads)
$$;

-- How many, committee by committee. Officers see all of them, a chair or secretary their own.
create or replace function public.standing_counts()
returns table (committee_id uuid, taking_part int, slipping int, fallen int, away int, not_judged int)
language sql stable security definer set search_path = public as $$
  with me as (select public.is_sc_officer() as officer, case when public.is_committee_admin() then public.current_user_committee_id() end as home)
  select s.committee_id, count(*) filter (where s.status = 'taking_part')::int, count(*) filter (where s.status = 'slipping')::int, count(*) filter (where s.status = 'fallen')::int,
    count(*) filter (where s.status = 'away')::int, count(*) filter (where s.status in ('new', 'unknown'))::int
  from me, lateral public.member_standing(case when me.officer then null else me.home end, null) s
  where me.officer or me.home is not null group by 1
$$;

-- Away until a day, or back today when no day is given. For yourself, or by your chair or secretary.
create or replace function public.set_away(p_person uuid, p_until date, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_home uuid := public.current_user_committee_id();
begin
  if not public.is_active_member() or public.is_sc_officer()
     or not exists (select 1 from public.profiles p where p.id = p_person and p.committee_id = v_home and p.membership_status = 'active' and p.platform_role is distinct from 'officer')
     or (p_person <> auth.uid() and not public.is_committee_admin()) then
    raise exception 'Only the member, or their chair or secretary, can change this.';
  end if;
  if p_until is not null and (p_until <= current_date or p_until > current_date + 183) then raise exception 'Choose a day in the next six months.'; end if;
  if char_length(coalesce(p_reason, '')) > 300 then raise exception 'Keep the reason under 300 characters.'; end if;

  -- Days already spent away stay as they were, so meetings missed then still don't count.
  delete from public.member_away where profile_id = p_person and from_on = current_date;
  update public.member_away set until_on = current_date - 1 where profile_id = p_person and until_on >= current_date;
  if p_until is not null then
    insert into public.member_away (profile_id, committee_id, until_on, reason, set_by) values (p_person, v_home, p_until, nullif(btrim(p_reason), ''), auth.uid());
  end if;
  -- The history says that it changed and until when. It never holds the reason.
  perform public.note_in_audit(case when p_until is null then 'part.back' else 'part.away' end, 'taking_part', p_person, v_home, p_person,
    jsonb_build_object('title', (select full_name from public.profiles where id = p_person), 'until', p_until));
end $$;

create or replace function public.note_contact(p_person uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_home uuid := public.current_user_committee_id();
begin
  if not public.is_committee_admin() or not exists (select 1 from public.profiles p where p.id = p_person and p.committee_id = v_home and p.membership_status = 'active' and p.platform_role is distinct from 'officer') then
    raise exception 'Only the chair or secretary can note this.';
  end if;
  if p_person = auth.uid() then raise exception 'Ask someone else to get in touch with you.'; end if;
  if char_length(coalesce(p_note, '')) > 300 then raise exception 'Keep the note under 300 characters.'; end if;
  insert into public.member_contacts (profile_id, committee_id, note, contacted_by) values (p_person, v_home, nullif(btrim(p_note), ''), auth.uid());
  perform public.note_in_audit('part.contacted', 'taking_part', p_person, v_home, p_person, jsonb_build_object('title', (select full_name from public.profiles where id = p_person)));
end $$;

revoke all on function public.my_standing(), public.people_standing(uuid), public.standing_counts(), public.set_away(uuid, date, text), public.note_contact(uuid, text) from public, anon;
grant execute on function public.my_standing(), public.people_standing(uuid), public.standing_counts(), public.set_away(uuid, date, text), public.note_contact(uuid, text) to authenticated;
