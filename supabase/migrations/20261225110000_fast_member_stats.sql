-- Member statistics, worked out once per committee.
--
-- The view used to call the attendance function for every profile the row rules
-- let through, and to test those rules again on every log and mark. With about
-- eighty people it ran past the statement time limit, and a chair saw an empty
-- team. This decides first whose figures the caller may see (themselves, or
-- everyone in their committee if they are its chair or secretary, exactly as
-- before) and then totals each table once. IOU officers are left out of the
-- committee: they oversee it and have no hours or attendance to meet.

create or replace function public.member_semester_rows()
returns table (
  member_id uuid,
  full_name text,
  joined_date date,
  committee_id uuid,
  attendance_rate numeric,
  total_hours numeric,
  member_status text
)
language sql
stable
security definer
set search_path = public
as $$
  with me as materialized (
    select auth.uid() as id, public.current_user_committee_id() as committee_id, public.is_committee_admin() as admin
  ),
  people as materialized (
    select p.id, p.full_name, p.joined_date, p.committee_id, c.semester_start, c.semester_end
    from me
    join public.profiles p on p.id = me.id or (me.admin and p.committee_id = me.committee_id and p.platform_role is distinct from 'officer')
    left join public.committees c on c.id = p.committee_id
  ),
  came as (
    select p.id,
      count(*) filter (where a.status = 'present') as present,
      count(*) filter (where a.status <> 'excused') as expected
    from people p
    join public.attendance a on a.member_id = p.id
    join public.meetings m on m.id = a.meeting_id and m.committee_id = p.committee_id
    where m.scheduled_at::date between p.semester_start and p.semester_end
    group by p.id
  ),
  served as (
    select p.id, sum(h.minutes) as minutes
    from people p
    join public.hours_log h on h.member_id = p.id
    where h.logged_at::date between p.semester_start and p.semester_end
    group by p.id
  )
  select p.id, p.full_name, p.joined_date, p.committee_id,
    round(coalesce(came.present::numeric / nullif(came.expected, 0) * 100, 0), 2),
    round(coalesce(served.minutes, 0)::numeric / 60, 2),
    case when coalesce(came.present::numeric / nullif(came.expected, 0) * 100, 0) >= 60 and coalesce(served.minutes, 0) >= 600
      then 'active' else 'inactive' end
  from people p
  left join came on came.id = p.id
  left join served on served.id = p.id
$$;

revoke all on function public.member_semester_rows() from public, anon;
grant execute on function public.member_semester_rows() to authenticated, service_role;

create or replace view public.member_semester_stats with (security_invoker = true) as
  select member_id, full_name, joined_date, committee_id, attendance_rate, total_hours, member_status
  from public.member_semester_rows();
