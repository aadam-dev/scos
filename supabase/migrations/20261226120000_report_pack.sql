-- The semester report pack: every committee's totals for any period.
--
-- Same rules as committee_standing() (20261225090000), which only knows the
-- semester now running. Once a committee's dates move on, an officer still has
-- to be able to report on the semester before. Totals only: no names of members,
-- no records. Officers only.

create or replace function public.programme_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not public.is_sc_officer() then
    raise exception 'Only SC officers can make the report pack.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Choose a period of up to 400 days.';
  end if;

  with scope as (
    select c.* from public.committees c where c.is_active
  ),
  seen as (
    -- One row per member per meeting in the period.
    select m.committee_id, m.id as meeting_id, m.scheduled_at, t.member_id, t.status
    from public.attendance t
    join public.meetings m on m.id = t.meeting_id
    join scope s on s.id = m.committee_id
    where m.scheduled_at::date between p_from and p_to
  ),
  claims as (
    select a.committee_id, a.date, a.category, a.lifecycle_status::text as stage, ap.member_id, coalesce(ap.claimed_minutes, 0) as minutes
    from public.activity_participants ap
    join public.activities a on a.id = ap.activity_id
    where a.date between p_from and p_to
  ),
  work as (
    select a.id, a.committee_id, a.date, a.category,
      (exists (select 1 from public.activity_media m where m.activity_id = a.id)
        or exists (select 1 from public.documents d where d.entity_type = 'activity' and d.entity_id = a.id)) as evidenced
    from public.activities a
    join scope s on s.id = a.committee_id
    where a.date between p_from and p_to
  ),
  held as (
    select m.committee_id, m.scheduled_at::date as day
    from public.meetings m join scope s on s.id = m.committee_id
    where m.status = 'completed' and m.scheduled_at::date between p_from and p_to
  ),
  people as (
    select p.committee_id, p.id,
      coalesce((select sum(c.minutes) from claims c where c.member_id = p.id), 0) as minutes,
      coalesce((select count(*) filter (where e.status = 'present')::numeric * 100 / nullif(count(*) filter (where e.status <> 'excused'), 0)
        from seen e where e.member_id = p.id and e.committee_id = p.committee_id), 0) as rate
    from public.profiles p
    join scope s on s.id = p.committee_id
    where p.membership_status = 'active' and p.platform_role is distinct from 'officer'
  ),
  committees as (
    select s.id as committee_id, s.name, s.slug, coalesce(s.city, s.location) as city, s.country,
      (select count(*) from people x where x.committee_id = s.id) as members,
      (select count(*) from people x where x.committee_id = s.id and x.minutes >= 600 and x.rate >= 60) as members_on_track,
      (select coalesce(sum(c.minutes), 0) from claims c where c.committee_id = s.id) as minutes_claimed,
      (select coalesce(sum(c.minutes), 0) from claims c where c.committee_id = s.id and c.stage in ('submitted_to_iou', 'iou_reviewed')) as minutes_sent,
      (select coalesce(sum(c.minutes), 0) from claims c where c.committee_id = s.id and c.stage = 'iou_reviewed') as minutes_reviewed,
      (select count(*) from work w where w.committee_id = s.id) as logs,
      (select count(*) from work w where w.committee_id = s.id and w.evidenced) as logs_with_evidence,
      (select count(*) from seen e where e.committee_id = s.id and e.status = 'present') as attendance_present,
      (select count(*) from seen e where e.committee_id = s.id and e.status <> 'excused') as attendance_expected,
      (select count(*) from held h where h.committee_id = s.id) as meetings_held,
      (select max(h.day) from held h where h.committee_id = s.id) as last_meeting_on,
      (select max(w.date) from work w where w.committee_id = s.id) as last_activity_on
    from scope s
  ),
  months as (
    select generate_series(date_trunc('month', p_from::timestamp), date_trunc('month', p_to::timestamp), interval '1 month')::date as month
  ),
  by_month as (
    select mo.month,
      (select coalesce(sum(c.minutes), 0) from claims c join scope s on s.id = c.committee_id where date_trunc('month', c.date::timestamp) = mo.month) as minutes_claimed,
      (select count(*) from work w where date_trunc('month', w.date::timestamp) = mo.month) as logs,
      (select count(*) from held h where date_trunc('month', h.day::timestamp) = mo.month) as meetings_held,
      (select count(*) from seen e where e.status = 'present' and date_trunc('month', e.scheduled_at::date::timestamp) = mo.month) as attendance_present,
      (select count(*) from seen e where e.status <> 'excused' and date_trunc('month', e.scheduled_at::date::timestamp) = mo.month) as attendance_expected
    from months mo
  ),
  by_kind as (
    select k.category,
      (select count(*) from work w where w.category is not distinct from k.category) as logs,
      (select coalesce(sum(c.minutes), 0) from claims c join scope s on s.id = c.committee_id where c.category is not distinct from k.category) as minutes_claimed
    from (select distinct category from work) k
  )
  select jsonb_build_object(
    'committees', coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from committees c), '[]'::jsonb),
    'months', coalesce((select jsonb_agg(to_jsonb(m) order by m.month) from by_month m), '[]'::jsonb),
    'kinds', coalesce((select jsonb_agg(to_jsonb(k) order by k.minutes_claimed desc, k.category) from by_kind k), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.programme_report(date, date) from public, anon;
grant execute on function public.programme_report(date, date) to authenticated;
