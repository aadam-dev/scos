-- Programme overview: how every committee is doing, for the officer desk.
--
-- Officers cannot read other committees' logs, attendance or hours (row-level
-- security keeps those inside the committee), so the desk used to show "no
-- activity yet" for committees it could not see. These functions return totals
-- only: no names, no records. An officer gets every committee; anyone else gets
-- their own committee and nothing more.

create or replace function public.committee_standing()
returns table (
  committee_id uuid,
  name text,
  slug text,
  city text,
  country text,
  members bigint,
  members_on_track bigint,
  minutes_claimed bigint,
  logs bigint,
  logs_with_evidence bigint,
  attendance_present bigint,
  attendance_expected bigint,
  meetings_held bigint,
  last_meeting_on date,
  last_activity_on date
)
language sql
stable
security definer
set search_path = public
as $$
  with scope as (
    select c.* from public.committees c
    where c.is_active
      and auth.uid() is not null
      and (public.is_sc_officer() or (c.id = public.current_user_committee_id() and public.is_active_member()))
  ),
  people as (
    select p.committee_id, p.id,
      coalesce((select sum(ap.claimed_minutes) from public.activity_participants ap
        join public.activities a on a.id = ap.activity_id
        where ap.member_id = p.id and a.date between s.semester_start and s.semester_end), 0) as minutes,
      public.calculate_member_attendance_rate(p.id, p.committee_id) as rate
    from public.profiles p
    join scope s on s.id = p.committee_id
    where p.membership_status = 'active' and p.platform_role is distinct from 'officer'
  ),
  people_totals as (
    select committee_id, count(*) as members,
      count(*) filter (where minutes >= 600 and rate >= 60) as on_track
    from people group by committee_id
  ),
  work as (
    select a.committee_id,
      count(*) as logs,
      count(*) filter (where exists (select 1 from public.activity_media m where m.activity_id = a.id)
        or exists (select 1 from public.documents d where d.entity_type = 'activity' and d.entity_id = a.id)) as with_evidence,
      max(a.date) as last_on
    from public.activities a
    join scope s on s.id = a.committee_id
    where a.date between s.semester_start and s.semester_end
    group by a.committee_id
  ),
  claimed as (
    select a.committee_id, sum(ap.claimed_minutes) as minutes
    from public.activity_participants ap
    join public.activities a on a.id = ap.activity_id
    join scope s on s.id = a.committee_id
    where a.date between s.semester_start and s.semester_end
    group by a.committee_id
  ),
  held as (
    select m.committee_id, count(*) as n, max(m.scheduled_at)::date as last_on
    from public.meetings m join scope s on s.id = m.committee_id
    where m.status = 'completed' and m.scheduled_at::date between s.semester_start and s.semester_end
    group by m.committee_id
  ),
  came as (
    select m.committee_id,
      count(*) filter (where t.status = 'present') as present,
      count(*) filter (where t.status <> 'excused') as expected
    from public.attendance t
    join public.meetings m on m.id = t.meeting_id
    join scope s on s.id = m.committee_id
    where m.scheduled_at::date between s.semester_start and s.semester_end
    group by m.committee_id
  )
  select s.id, s.name, s.slug, coalesce(s.city, s.location), s.country,
    coalesce(pt.members, 0), coalesce(pt.on_track, 0),
    coalesce(cl.minutes, 0)::bigint, coalesce(w.logs, 0), coalesce(w.with_evidence, 0),
    coalesce(ca.present, 0), coalesce(ca.expected, 0),
    coalesce(h.n, 0), h.last_on, w.last_on
  from scope s
  left join people_totals pt on pt.committee_id = s.id
  left join work w on w.committee_id = s.id
  left join claimed cl on cl.committee_id = s.id
  left join held h on h.committee_id = s.id
  left join came ca on ca.committee_id = s.id
  order by s.name;
$$;

-- Month by month, for the charts. No committee means the whole programme,
-- which only an officer may ask for.
create or replace function public.programme_months(p_committee uuid default null, p_months int default 6)
returns table (
  month date,
  minutes_claimed bigint,
  logs bigint,
  meetings_held bigint,
  attendance_present bigint,
  attendance_expected bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with allowed as (
    select 1 where auth.uid() is not null
      and (public.is_sc_officer() or (p_committee is not null and p_committee = public.current_user_committee_id() and public.is_active_member()))
  ),
  months as (
    select generate_series(
      date_trunc('month', current_date) - make_interval(months => least(greatest(p_months, 1), 24) - 1),
      date_trunc('month', current_date), interval '1 month')::date as month
    from allowed
  )
  select mo.month,
    coalesce((select sum(ap.claimed_minutes) from public.activity_participants ap join public.activities a on a.id = ap.activity_id
      where (p_committee is null or a.committee_id = p_committee) and a.date >= mo.month and a.date < mo.month + interval '1 month'), 0)::bigint,
    (select count(*) from public.activities a
      where (p_committee is null or a.committee_id = p_committee) and a.date >= mo.month and a.date < mo.month + interval '1 month'),
    (select count(*) from public.meetings m where m.status = 'completed'
      and (p_committee is null or m.committee_id = p_committee) and m.scheduled_at >= mo.month and m.scheduled_at < mo.month + interval '1 month'),
    (select count(*) from public.attendance t join public.meetings m on m.id = t.meeting_id where t.status = 'present'
      and (p_committee is null or m.committee_id = p_committee) and m.scheduled_at >= mo.month and m.scheduled_at < mo.month + interval '1 month'),
    (select count(*) from public.attendance t join public.meetings m on m.id = t.meeting_id where t.status <> 'excused'
      and (p_committee is null or m.committee_id = p_committee) and m.scheduled_at >= mo.month and m.scheduled_at < mo.month + interval '1 month')
  from months mo
  order by mo.month;
$$;

revoke all on function public.committee_standing() from public, anon;
revoke all on function public.programme_months(uuid, int) from public, anon;
grant execute on function public.committee_standing() to authenticated;
grant execute on function public.programme_months(uuid, int) to authenticated;
