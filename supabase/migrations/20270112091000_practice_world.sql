-- Open, switch, reset and leave a visitor's own practice world.
-- Also keeps practice committees out of live officer totals, and stops practice
-- actions from emailing real people or live officers.

-- ---------- programme totals ----------
create or replace function public.committee_standing()
returns table (
  committee_id uuid, name text, slug text, city text, country text, members bigint, members_on_track bigint,
  minutes_claimed bigint, logs bigint, logs_with_evidence bigint, attendance_present bigint, attendance_expected bigint,
  meetings_held bigint, last_meeting_on date, last_activity_on date
)
language sql stable security definer set search_path = public as $$
  with scope as (
    select c.* from public.committees c
    where auth.uid() is not null
      and (
        (public.is_sc_officer() and c.is_active and not c.is_sandbox)
        or (public.is_sandbox_officer() and c.is_sandbox and c.sandbox_owner = auth.uid())
        or (c.id = public.current_user_committee_id() and public.is_active_member())
      )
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

create or replace function public.programme_months(p_committee uuid default null, p_months int default 6)
returns table (month date, minutes_claimed bigint, logs bigint, meetings_held bigint, attendance_present bigint, attendance_expected bigint)
language sql stable security definer set search_path = public as $$
  with allowed as (
    select 1 where auth.uid() is not null
      and (
        (p_committee is null and public.is_sc_officer())
        or (p_committee is not null and public.officer_sees_committee(p_committee))
        or (p_committee is not null and p_committee = public.current_user_committee_id() and public.is_active_member())
      )
  ),
  months as (
    select generate_series(
      date_trunc('month', current_date) - make_interval(months => least(greatest(p_months, 1), 24) - 1),
      date_trunc('month', current_date), interval '1 month')::date as month
    from allowed
  ),
  scope as (
    select c.id from public.committees c
    where case
      when p_committee is not null then c.id = p_committee
      when public.is_sandbox_officer() then c.is_sandbox and c.sandbox_owner = auth.uid()
      else c.is_active and not c.is_sandbox
    end
  )
  select mo.month,
    coalesce((select sum(ap.claimed_minutes) from public.activity_participants ap join public.activities a on a.id = ap.activity_id
      where a.committee_id in (select id from scope) and a.date >= mo.month and a.date < mo.month + interval '1 month'), 0)::bigint,
    (select count(*) from public.activities a
      where a.committee_id in (select id from scope) and a.date >= mo.month and a.date < mo.month + interval '1 month'),
    (select count(*) from public.meetings m where m.status = 'completed'
      and m.committee_id in (select id from scope) and m.scheduled_at >= mo.month and m.scheduled_at < mo.month + interval '1 month'),
    (select count(*) from public.attendance t join public.meetings m on m.id = t.meeting_id where t.status = 'present'
      and m.committee_id in (select id from scope) and m.scheduled_at >= mo.month and m.scheduled_at < mo.month + interval '1 month'),
    (select count(*) from public.attendance t join public.meetings m on m.id = t.meeting_id where t.status <> 'excused'
      and m.committee_id in (select id from scope) and m.scheduled_at >= mo.month and m.scheduled_at < mo.month + interval '1 month')
  from months mo
  order by mo.month;
$$;

create or replace function public.programme_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare result jsonb;
begin
  if auth.uid() is null or not (public.is_sc_officer() or public.is_sandbox_officer()) then
    raise exception 'Only SC officers can make the report pack.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'Choose a period of up to 400 days.';
  end if;

  with scope as (
    select c.* from public.committees c
    where case
      when public.is_sandbox_officer() then c.is_sandbox and c.sandbox_owner = auth.uid()
      else c.is_active and not c.is_sandbox
    end
  ),
  seen as (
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
    join scope s on s.id = a.committee_id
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
end $$;

create or replace function public.meeting_rhythm()
returns table (committee_id uuid, name text, slug text, country text, members bigint, has_plan boolean, last_held_at timestamptz, next_at timestamptz,
  held_this_month bigint, not_held bigint, to_confirm bigint, minutes_owed bigint, owed_since timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.slug, c.country,
    (select count(*) from public.profiles p where p.committee_id = c.id and p.membership_status = 'active' and p.platform_role is distinct from 'officer'),
    exists (select 1 from public.committee_meeting_plans x where x.committee_id = c.id),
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
  where auth.uid() is not null
    and (
      (public.is_sc_officer() and c.is_active and not c.is_sandbox)
      or (public.is_sandbox_officer() and c.is_sandbox and c.sandbox_owner = auth.uid())
      or (c.id = public.current_user_committee_id() and public.is_committee_admin())
    )
  group by c.id
  order by c.name
$$;

create or replace function public.awareness_progress(p_cycle uuid)
returns table (
  committee_id uuid, committee_name text, report_id uuid, status text, internal_status text, entries int, ready_entries int,
  images int, contributors int, sections_done int, sections_total int, open_comments int, last_activity_at timestamptz,
  submitted_at timestamptz, deadline timestamptz
)
language sql stable security definer set search_path = public set row_security = off as $$
  select
    c.id, c.name, r.id, coalesce(r.status::text, 'missing'), coalesce(r.internal_status, 'compiling'),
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
  where (
      (not c.is_sandbox and coalesce(c.status::text, 'active') = 'active' and coalesce(c.is_active, true))
      or (c.is_sandbox and c.sandbox_owner = auth.uid())
    )
    and (r.id is not null or exists (
      select 1 from public.profiles p where p.committee_id = c.id and p.membership_status = 'active'
    ))
    and (
      auth.uid() is null and not c.is_sandbox
      or public.is_sc_officer() and not c.is_sandbox
      or public.is_sandbox_officer() and c.sandbox_owner = auth.uid()
      or c.id = public.current_user_committee_id()
    )
  order by c.name
$$;

create or replace function public.people_standing(p_committee uuid)
returns table (profile_id uuid, full_name text, status text, missed_in_a_row int, meetings_counted int, meetings_came int,
  last_came_on date, last_service_on date, away_until date, away_reason text, contacted_at timestamptz, contacted_by text, contact_note text)
language sql stable security definer set search_path = public as $$
  with me as (
    select public.officer_sees_committee(p_committee) as officer,
      public.is_committee_admin() and public.current_user_committee_id() = p_committee as leads
  )
  select s.profile_id, s.full_name, s.status, s.missed_in_a_row, s.meetings_counted, s.meetings_came, s.last_came_on, s.last_service_on, s.away_until,
    case when me.leads then s.away_reason end, s.contacted_at, s.contacted_by, case when me.leads then s.contact_note end
  from me, lateral public.member_standing(p_committee, null) s
  where p_committee is not null and (me.officer or me.leads)
$$;

create or replace function public.standing_counts()
returns table (committee_id uuid, taking_part int, slipping int, fallen int, away int, not_judged int)
language sql stable security definer set search_path = public as $$
  with me as (
    select public.is_sc_officer() as live_officer, public.is_sandbox_officer() as practice_officer,
      case when public.is_committee_admin() then public.current_user_committee_id() end as home
  )
  select s.committee_id, count(*) filter (where s.status = 'taking_part')::int, count(*) filter (where s.status = 'slipping')::int, count(*) filter (where s.status = 'fallen')::int,
    count(*) filter (where s.status = 'away')::int, count(*) filter (where s.status in ('new', 'unknown'))::int
  from me, lateral public.member_standing(
    case when me.live_officer or me.practice_officer then null else me.home end, null) s
  join public.committees c on c.id = s.committee_id
  where (me.live_officer and not c.is_sandbox)
     or (me.practice_officer and c.is_sandbox and c.sandbox_owner = auth.uid())
     or (me.home is not null and s.committee_id = me.home)
  group by 1
$$;

create or replace function public.committee_directory(p_committee uuid default null)
returns table (id uuid, full_name text, role text, "position" text, avatar_url text, joined_date date)
language sql stable security definer set search_path = public set row_security = off as $$
  select p.id, p.full_name, p.role::text, p.position::text, p.avatar_url, p.joined_date
  from public.profiles p
  where p.membership_status = 'active'
    and (
      (p_committee is not null and public.officer_sees_committee(p_committee) and p.committee_id = p_committee)
      or (
        public.is_active_member()
        and p.committee_id = public.current_user_committee_id()
        and (p_committee is null or p_committee = public.current_user_committee_id())
      )
    )
  order by p.full_name
$$;

-- ---------- officer decisions stay on the committee they may see ----------
create or replace function public.answer_request(p_request uuid, p_status text, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.officer_requests; v_reply text := nullif(trim(coalesce(p_reply, '')), '');
begin
  select * into r from public.officer_requests where id = p_request for update;
  if not found or r.status = 'withdrawn' then raise exception 'This request was taken back.' using errcode = 'P0001'; end if;
  if not public.officer_may(r.committee_id) then raise exception 'Only SC Officers can answer requests.' using errcode = '42501'; end if;
  if r.author_id = auth.uid() then raise exception 'Another SC Officer has to answer your own request.' using errcode = 'P0001'; end if;
  if r.status <> 'open' then raise exception 'This has already been answered.' using errcode = 'P0001'; end if;
  if not (p_status = 'answered' and r.kind = 'idea' or p_status in ('approved', 'declined') and r.kind in ('speaker', 'funding')) then
    raise exception 'That answer does not fit this request.' using errcode = 'P0001';
  end if;
  if p_status <> 'approved' and v_reply is null then raise exception 'Write a reply, so they know why.' using errcode = 'P0001'; end if;
  update public.officer_requests set status = p_status, reply = v_reply, decided_by = auth.uid(), decided_at = now() where id = r.id;
  perform public.note_in_audit('request.' || p_status, 'officer_request', r.id, r.committee_id, r.author_id, jsonb_build_object('kind', r.kind, 'title', r.title));
end $$;

create or replace function public.take_issue(p_request uuid, p_owner uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.officer_requests; v_owner uuid := coalesce(p_owner, auth.uid());
begin
  select * into r from public.officer_requests where id = p_request and kind = 'issue' for update;
  if not found or r.status in ('withdrawn', 'solved') then raise exception 'This issue is closed.' using errcode = 'P0001'; end if;
  if not public.officer_may(r.committee_id) then raise exception 'Only SC Officers take an issue.' using errcode = '42501'; end if;
  if v_owner = r.author_id then raise exception 'Another SC Officer has to look at it.' using errcode = 'P0001'; end if;
  if public.is_sandbox_officer() then
    if v_owner is distinct from auth.uid() then raise exception 'Pick an SC Officer.' using errcode = 'P0001'; end if;
  elsif not exists (select 1 from public.profiles where id = v_owner and platform_role = 'officer' and membership_status = 'active') then
    raise exception 'Pick an SC Officer.' using errcode = 'P0001';
  end if;
  update public.officer_requests set owner_id = v_owner, status = case when status = 'open' then 'looking' else status end where id = r.id;
  perform public.note_in_audit('issue.taken', 'officer_request', r.id, r.committee_id, r.author_id, jsonb_build_object('owner_id', v_owner));
end $$;

create or replace function public.reply_issue(p_request uuid, p_body text, p_to text default null)
returns text language plpgsql security definer set search_path = public as $$
declare r public.officer_requests; me public.profiles; v_officer boolean; v_to text; v_body text := nullif(trim(p_body), '');
begin
  select * into me from public.profiles where id = auth.uid();
  select * into r from public.officer_requests where id = p_request and kind = 'issue' for update;
  if not found or me.id is null or not public.is_active_member() then raise exception 'That issue was not found.' using errcode = '42501'; end if;
  v_officer := public.officer_may(r.committee_id) and r.author_id is distinct from me.id;
  if not v_officer and r.author_id is distinct from me.id and not (r.committee_id = me.committee_id and public.is_committee_admin()) then raise exception 'That issue was not found.' using errcode = '42501'; end if;
  if r.status = 'withdrawn' then raise exception 'This issue was taken back.' using errcode = 'P0001'; end if;
  if v_officer then
    if p_to not in ('looking', 'waiting', 'solved') or p_to is null then raise exception 'Say what happens next.' using errcode = 'P0001'; end if;
    v_to := p_to;
  else
    v_to := case when p_to = 'solved' then 'solved' when r.owner_id is null then 'open' else 'looking' end;
  end if;
  if v_body is null and (v_officer or v_to <> 'solved') then raise exception 'Write a message.' using errcode = 'P0001'; end if;
  if (select count(*) from public.officer_messages where author_id = me.id and created_at > now() - interval '1 hour') >= 60 then raise exception 'That is a lot of messages. Wait a little.' using errcode = 'P0001'; end if;
  if v_body is not null then
    insert into public.officer_messages (request_id, author_id, author_name, from_officer, body) values (r.id, me.id, me.full_name, v_officer, v_body);
  end if;
  update public.officer_requests set status = v_to,
    owner_id = case when v_officer then coalesce(owner_id, me.id) else owner_id end,
    first_reply_at = case when v_officer then coalesce(first_reply_at, now()) else first_reply_at end,
    decided_by = case when v_to = 'solved' then me.id end, decided_at = case when v_to = 'solved' then now() end
  where id = r.id;
  if v_to is distinct from r.status then perform public.note_in_audit('issue.' || v_to, 'officer_request', r.id, r.committee_id, r.author_id, '{}'::jsonb); end if;
  return v_to;
end $$;

create or replace function public.decide_funding(p_id uuid, p_to text, p_lines jsonb default null, p_note text default null, p_seen timestamptz default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare f public.funding_requests; l record; v_line numeric; v_sum numeric := 0; v_total numeric; v_pot numeric; v_left numeric; v_note text := nullif(trim(p_note), ''); v_practice boolean;
begin
  select * into f from public.funding_requests where id = p_id for update;
  if not found or f.status = 'draft' then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
  if not public.officer_may(f.committee_id) then raise exception 'Only SC Officers decide on funding.' using errcode = '42501'; end if;
  if auth.uid() in (f.author_id, f.sent_by) then raise exception 'Another SC Officer has to decide on your own request.' using errcode = 'P0001'; end if;
  if p_seen is not null and f.updated_at is distinct from p_seen then raise exception 'This budget has changed since you opened it. Reload the page and look at it again.' using errcode = 'P0001'; end if;
  v_practice := exists (select 1 from public.committees c where c.id = f.committee_id and c.is_sandbox);
  if p_to = 'reopen' then
    if f.status not in ('approved', 'declined') then raise exception 'Only a decision with no money sent can be changed.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.finance_entries where funding_id = f.id) then raise exception 'The committee has already spent from it.' using errcode = 'P0001'; end if;
    if v_note is null then raise exception 'Say why the decision is changing.' using errcode = 'P0001'; end if;
    update public.funding_lines set approved = null where request_id = f.id;
    update public.funding_requests set status = 'sent', approved = null, decided_by = null, decided_at = null, updated_at = now() where id = f.id;
  else
    if f.status not in ('sent', 'question') then raise exception 'It is not waiting for a decision.' using errcode = 'P0001'; end if;
    if p_to in ('question', 'declined') then
      if v_note is null then raise exception '%', case p_to when 'question' then 'Write your question.' else 'Say why, so they can plan again.' end using errcode = 'P0001'; end if;
      update public.funding_requests set status = p_to, decided_by = case when p_to = 'declined' then auth.uid() end, decided_at = case when p_to = 'declined' then now() end, updated_at = now() where id = f.id;
    elsif p_to = 'approved' then
      for l in select * from public.funding_lines where request_id = f.id loop
        v_line := (p_lines ->> l.id::text)::numeric;
        if v_line is null then raise exception 'This budget has changed since you opened it. Reload the page and look at it again.' using errcode = 'P0001'; end if;
        if v_line < 0 or v_line > l.usd then raise exception 'You can lower a line, not raise it.' using errcode = 'P0001'; end if;
        update public.funding_lines set approved = v_line where id = l.id;
        v_sum := v_sum + v_line;
      end loop;
      v_total := v_sum - f.own_share;
      if v_total <= 0 then raise exception 'Nothing is left to approve. Decline it instead.' using errcode = 'P0001'; end if;
      if v_total < f.asked and v_note is null then raise exception 'Say why it was reduced.' using errcode = 'P0001'; end if;
      if not v_practice then
        perform pg_advisory_xact_lock(hashtext('funding_pot:' || f.half_year));
        select amount into v_pot from public.funding_pots where half_year = f.half_year;
        if not found then raise exception 'Set the funds for % first.', public.half_label(f.half_year) using errcode = 'P0001'; end if;
        v_left := v_pot - public.funding_given(f.half_year);
        if v_total > v_left then raise exception 'Only USD % is left for %.', to_char(v_left, 'FM999,999,990.00'), public.half_label(f.half_year) using errcode = 'P0001'; end if;
      end if;
      update public.funding_requests set status = 'approved', approved = v_total, decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = f.id;
    else raise exception 'Unknown step.' using errcode = 'P0001'; end if;
  end if;
  perform public.say_about_funding(f.id, v_note, true);
  perform public.note_in_audit('funding.' || p_to, 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', v_total, 'asked', f.asked));
  return v_total;
end $$;

create or replace function public.review_funding_report(p_id uuid, p_accept boolean, p_returned numeric default 0, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare f public.funding_requests; v_spent numeric; v_most numeric;
begin
  select * into f from public.funding_requests where id = p_id for update;
  if not found or f.status <> 'reported' then raise exception 'There is no report waiting.' using errcode = 'P0001'; end if;
  if not public.officer_may(f.committee_id) then raise exception 'Only SC Officers review a report.' using errcode = '42501'; end if;
  if auth.uid() in (f.author_id, f.sent_by, f.reported_by) then raise exception 'Another SC Officer has to review your own report.' using errcode = 'P0001'; end if;
  if p_accept then
    select coalesce(sum(amount), 0) into v_spent from public.finance_entries where funding_id = f.id and entry_type = 'out';
    v_most := greatest(coalesce(f.received_amount, f.approved) - v_spent, 0);
    if coalesce(p_returned, 0) < 0 or coalesce(p_returned, 0) > v_most then raise exception 'At most USD % was left over.', to_char(v_most, 'FM999,999,990.00') using errcode = 'P0001'; end if;
    update public.funding_requests set status = 'closed', returned = round(coalesce(p_returned, 0), 2), closed_at = now(), updated_at = now() where id = f.id;
    if round(coalesce(p_returned, 0), 2) > 0 then
      insert into public.finance_entries (committee_id, campaign, entry_type, amount, currency, note, created_by, funding_id)
      values (f.committee_id, f.title, 'out', round(p_returned, 2), 'USD', 'Sent back to IOU', auth.uid(), f.id);
    end if;
  else
    if nullif(trim(p_note), '') is null then raise exception 'Say what is missing.' using errcode = 'P0001'; end if;
    update public.funding_requests set status = 'received', updated_at = now() where id = f.id;
  end if;
  perform public.say_about_funding(f.id, p_note, true);
  perform public.note_in_audit(case when p_accept then 'funding.closed' else 'funding.report_returned' end, 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', case when p_accept and coalesce(p_returned, 0) > 0 then round(p_returned, 2) end));
end $$;

create or replace function public.decide_service_form(p_form uuid, p_step text, p_grades jsonb default null, p_remarks text default null, p_note text default null, p_sent_at timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
declare f public.service_forms; d public.form_details;
begin
  select * into f from public.service_forms where id = p_form for update;
  if f.id is null or f.kind <> 'committee' then raise exception 'That form was not found.' using errcode = 'P0001'; end if;
  if not public.officer_may(f.committee_id) then raise exception 'Only an SC Officer can sign these forms.' using errcode = '42501'; end if;
  if f.member_id = auth.uid() then raise exception 'You can''t sign your own form. Ask another officer.' using errcode = 'P0001'; end if;
  if p_step in ('sign', 'return') then
    if f.status <> 'sent' then raise exception 'This form is not waiting for a signature.' using errcode = 'P0001'; end if;
    if p_sent_at is distinct from f.sent_at then raise exception 'The student changed this form while you had it open. Read it again before you decide.' using errcode = 'P0001'; end if;
  end if;
  if p_step = 'sign' then
    select * into d from public.form_details where profile_id = auth.uid();
    perform public.write_signature(p_form, p_grades, p_remarks, d.sign_name, d.sign_email, d.signature, auth.uid());
    perform public.note_form(p_form, 'sign');
  elsif p_step = 'return' then
    perform public.give_form_back(p_form, p_note);
    perform public.note_form(p_form, 'return', btrim(p_note));
  elsif p_step = 'unsign' then
    if f.status not in ('signed', 'uploaded') then raise exception 'Only a signature IOU has not answered can be taken back.' using errcode = 'P0001'; end if;
    perform public.give_form_back(p_form, p_note);
    perform public.note_form(p_form, 'unsign', btrim(p_note));
  else raise exception 'Unknown step.' using errcode = 'P0001'; end if;
end $$;

create or replace function public.confirm_service_form(p_form uuid)
returns void language plpgsql security definer set search_path = public as $$
declare f public.service_forms;
begin
  select * into f from public.service_forms where id = p_form for update;
  if f.id is null or not (public.officer_may(f.committee_id) or (f.committee_id = public.current_user_committee_id() and public.is_committee_admin() and public.is_active_member())) then
    raise exception 'Only a chair, secretary or SC Officer can confirm this.' using errcode = 'P0001';
  end if;
  if f.member_id = auth.uid() then raise exception 'You can''t confirm your own hours. Ask your chair, secretary or SC Officer.' using errcode = 'P0001'; end if;
  if f.status <> 'accepted' then raise exception 'IOU has not approved this one yet.' using errcode = 'P0001'; end if;
  if f.confirmed_at is not null then return; end if;
  update public.service_forms set confirmed_at = now(), confirmed_by = auth.uid(), updated_at = now() where id = p_form;
  perform public.move_form_logs(p_form, 'iou_reviewed');
  perform public.note_form(p_form, 'confirm');
end $$;

create or replace function public.transfer_member(p_profile uuid, p_target_committee uuid, p_reason text default null)
returns text language plpgsql security definer set search_path = public as $$
declare actor uuid := auth.uid(); target record;
begin
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null then raise exception 'Member not found.'; end if;
  if not public.officer_may(target.committee_id) or not public.officer_may(p_target_committee) then
    raise exception 'Only an IOU officer can move someone to another committee.' using errcode = '42501';
  end if;
  if public.is_sandbox_officer() and exists (
    select 1 from public.committees c
    where c.id in (target.committee_id, p_target_committee) and (not c.is_sandbox or c.sandbox_owner is distinct from auth.uid())
  ) then
    raise exception 'Practice members stay in the practice committees.';
  end if;
  if target.membership_status <> 'active' then raise exception 'Only an active member can be transferred.'; end if;
  if target.committee_id = p_target_committee then raise exception 'They are already in that committee.'; end if;
  if not exists (select 1 from public.committees c where c.id = p_target_committee) then raise exception 'Committee not found.'; end if;
  update public.profiles set committee_id = p_target_committee, role = 'member', "position" = 'none',
    status_changed_at = now(), status_changed_by = actor where id = target.id;
  insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, reason, actor_id)
  values (target.id, target.committee_id, 'transferred_out', target.role::text, 'member', nullif(trim(coalesce(p_reason, '')), ''), actor),
         (target.id, p_target_committee, 'transferred_in', target.role::text, 'member', nullif(trim(coalesce(p_reason, '')), ''), actor);
  return 'transferred';
end $$;

create or replace function public.reopen_semester(p_semester uuid, p_reason text)
returns public.committee_semesters language plpgsql security definer set search_path = public as $$
declare s public.committee_semesters;
begin
  select * into s from public.committee_semesters where id = p_semester;
  if auth.uid() is null or not public.officer_may(s.committee_id) then
    raise exception 'Only an officer can reopen a closed semester.';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Say why it is being reopened.';
  end if;
  update public.committee_semesters set reopened_at = now(), reopened_by = auth.uid(), reopen_reason = trim(p_reason), updated_at = now()
  where id = p_semester and reopened_at is null returning * into s;
  if not found then raise exception 'That semester is not closed.'; end if;
  return s;
end $$;

-- Live officers writing to every committee must not reach practice people.
create or replace function public.send_announcement(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_officer boolean := public.is_sc_officer() or public.is_sandbox_officer();
  v_global boolean := coalesce(p ->> 'scope', '') = 'global';
  v_committee uuid := public.current_user_committee_id();
  v_ids uuid[] := array(select value::uuid from jsonb_array_elements_text(coalesce(p -> 'committee_ids', '[]'::jsonb)));
  a public.announcements; v_people uuid[]; v_emails uuid[];
begin
  if v_global and not v_officer then raise exception 'Only an SC Officer can write to every committee.' using errcode = '42501'; end if;
  if not v_global and (v_committee is null or not (public.is_active_member() and public.is_committee_admin())) then
    raise exception 'Only the chair or secretary can write to the committee.' using errcode = '42501';
  end if;
  if public.is_sandbox_officer() and v_global and exists (
    select 1 from unnest(v_ids) chosen(id)
    where not public.officer_sees_committee(chosen.id)
  ) then
    raise exception 'A practice officer can only write to the practice committees.';
  end if;
  if length(trim(p ->> 'title')) not between 3 and 160 or p ->> 'title' is null then raise exception 'Give it a headline of 3 to 160 letters.' using errcode = 'P0001'; end if;
  if length(trim(p ->> 'body')) not between 10 and 6000 or p ->> 'body' is null then raise exception 'Write a message of 10 to 6,000 letters.' using errcode = 'P0001'; end if;
  if v_global and p ->> 'audience' = 'committees' and cardinality(v_ids) = 0 then raise exception 'Choose at least one committee.' using errcode = 'P0001'; end if;
  if p ->> 'ask' = 'coming' and nullif(p ->> 'happens_at', '') is null then raise exception 'Say when it is, so people know if they can come.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'happens_at', '')::timestamptz < now() then raise exception 'That time has passed.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'reply_by', '')::date < current_date then raise exception 'The day to reply by has passed.' using errcode = 'P0001'; end if;

  insert into public.announcements (scope, committee_id, title, body, created_by, published_at, audience, committee_ids, ask, urgent, happens_at, link, reply_by)
  values (
    case when v_global then 'global' else 'committee' end, case when v_global then null else v_committee end, trim(p ->> 'title'), trim(p ->> 'body'), auth.uid(), now(),
    case when v_global then coalesce(p ->> 'audience', 'everyone') else 'everyone' end, case when v_global and p ->> 'audience' = 'committees' then v_ids else '{}' end,
    coalesce(p ->> 'ask', 'none'), coalesce((p ->> 'urgent')::boolean, false),
    nullif(p ->> 'happens_at', '')::timestamptz, nullif(p ->> 'link', ''), case when coalesce(p ->> 'ask', 'none') <> 'none' then nullif(p ->> 'reply_by', '')::date end
  ) returning * into a;

  with sent as (
    insert into public.announcement_recipients (announcement_id, profile_id, committee_id)
    select a.id, q.id, q.committee_id from public.profiles q
    where q.membership_status = 'active' and q.id <> auth.uid() and case
      when not v_global then q.committee_id = v_committee
      when public.is_sandbox_officer() then q.committee_id in (select c.id from public.committees c where c.is_sandbox and c.sandbox_owner = auth.uid())
        and (a.audience <> 'committees' or q.committee_id = any (v_ids))
        and (a.audience <> 'chairs' or q.role in ('chair', 'secretary'))
      when a.audience = 'everyone' then not exists (select 1 from public.committees c where c.id = q.committee_id and c.is_sandbox)
      when a.audience = 'committees' then q.committee_id = any (v_ids) and not exists (select 1 from public.committees c where c.id = q.committee_id and c.is_sandbox)
      else q.role in ('chair', 'secretary') and q.committee_id is not null
        and not exists (select 1 from public.committees c where c.id = q.committee_id and c.is_sandbox) end
    returning profile_id
  ) select array_agg(profile_id) into v_people from sent;
  if v_people is null then raise exception 'Nobody has joined there yet, so there is no one to tell.' using errcode = 'P0001'; end if;
  v_emails := public.deliver_announcement(a.id, v_people, case when a.urgent then 'Urgent: ' else '' end || a.title, public.announcement_line(a));
  return jsonb_build_object('id', a.id, 'people', cardinality(v_people), 'emails', to_jsonb(v_emails));
end $$;

-- Practice committees are inactive, so member standing has to include them when asked.
create or replace function public.member_standing(p_committee uuid default null, p_person uuid default null)
returns table (profile_id uuid, full_name text, committee_id uuid, status text, missed_in_a_row int, meetings_counted int, meetings_came int,
  last_came_on date, last_service_on date, away_until date, away_reason text, contacted_at timestamptz, contacted_by text, contact_note text)
language sql stable security definer set search_path = public as $$
  with people as (
    select p.id, p.full_name, p.committee_id, p.joined_date, c.semester_start, c.semester_end
    from public.profiles p join public.committees c on c.id = p.committee_id and (c.is_active or c.is_sandbox)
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

create or replace function public.deliver_announcement(p_id uuid, p_people uuid[], p_title text, p_body text)
returns uuid[] language plpgsql security definer set search_path = public as $$
declare a public.announcements; v_href text := '/announcements/' || p_id; v_daily timestamptz := date_trunc('day', now()) + interval '8 hours'; v_emails uuid[];
begin
  select * into a from public.announcements where id = p_id;
  if v_daily <= now() then v_daily := v_daily + interval '1 day'; end if;
  insert into public.notifications (committee_id, recipient_id, type, title, body, href, category, priority, actor_id)
  select p.committee_id, p.id, 'announcement.published', p_title, p_body, v_href, 'announcements', case when a.urgent then 'high' else 'normal' end, auth.uid()
  from public.profiles p left join public.notification_preferences np on np.user_id = p.id and np.category = 'announcements'
  where p.id = any (p_people) and (a.urgent or coalesce(np.in_app, true));
  with queued as (
    insert into public.email_events (committee_id, recipient_id, to_email, subject, template, payload, status, scheduled_for)
    select p.committee_id, p.id, p.email, 'SCOS: ' || p_title, 'notification',
      jsonb_build_object('title', p_title, 'body', p_body, 'href', v_href, 'category', 'announcements'), 'queued',
      case when coalesce(np.email, 'instant') = 'daily' and not a.urgent then v_daily else now() end
    from public.profiles p left join public.notification_preferences np on np.user_id = p.id and np.category = 'announcements'
    where p.id = any (p_people) and p.email is not null and (a.urgent or coalesce(np.email, 'instant') <> 'off')
      and p.email not like '%@sandbox.scos.invalid'
      and not exists (select 1 from public.committees c where c.id = p.committee_id and c.is_sandbox)
    returning id, scheduled_for
  ) select array_agg(id) filter (where scheduled_for <= now()) into v_emails from queued;
  return coalesce(v_emails, '{}');
end $$;

-- Practice messages stay in the app. They do not email the visitor or a live officer.
create or replace function public.notify_event(p_audience text, p_category text, p_type text, p_title text, p_body text, p_href text default null, p_committee uuid default null, p_member uuid default null, p_priority text default 'normal', p_email_subject text default null, p_actor uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := coalesce(auth.uid(), p_actor);
  v_actor_committee uuid;
  v_officer boolean := false;
  v_admin boolean := false;
  v_mandatory boolean := p_category in ('record', 'awareness', 'account');
  v_daily timestamptz;
  v_recipients uuid[];
  v_delivered int := 0;
  v_emails uuid[] := '{}';
  r record;
  v_email_id uuid;
  v_practice boolean := exists (select 1 from public.committees c where c.id = p_committee and c.is_sandbox);
begin
  if p_audience not in ('member', 'admins', 'committee', 'treasurer', 'officers', 'chairs', 'everyone') then
    raise exception 'Unknown audience %', p_audience;
  end if;

  if v_actor is not null then
    select a.committee_id,
      (a.platform_role = 'officer' and a.membership_status = 'active' and a.sandbox_view is null)
        or (a.sandbox_view = 'officer' and a.membership_status = 'active'),
      a.membership_status = 'active' and a.role in ('chair', 'secretary')
      into v_actor_committee, v_officer, v_admin from public.profiles a where a.id = v_actor;
    if not found then raise exception 'Unknown sender.'; end if;
  end if;
  if v_actor is not null and not coalesce(v_officer, false) then
    if p_audience in ('chairs', 'everyone') then
      raise exception 'Only an IOU SC Officer can notify every committee.';
    end if;
    if p_audience in ('member', 'admins', 'committee', 'treasurer')
       and (p_committee is null or p_committee is distinct from v_actor_committee)
       and not (
         p_audience = 'admins'
         and exists (
           select 1 from public.membership_requests mr
           where mr.user_id = v_actor and mr.committee_id = p_committee and mr.status = 'pending'
         )
       ) then
      raise exception 'You can only notify people in your own committee.';
    end if;
    if p_audience = 'committee' and not v_admin then
      raise exception 'Only a chair or secretary can notify the whole committee.';
    end if;
    if p_audience = 'officers' and not v_admin then
      raise exception 'Only a chair or secretary can notify the IOU SC Officers.';
    end if;
    if p_audience = 'member' and not exists (
      select 1 from public.profiles t
      where t.id = p_member
        and (
          t.committee_id = v_actor_committee
          or exists (
            select 1 from public.membership_requests mr
            where mr.user_id = t.id and mr.committee_id = v_actor_committee
          )
        )
    ) then
      raise exception 'You can only notify people in your own committee.';
    end if;
  end if;
  if v_actor is not null and public.is_sandbox_officer() and p_committee is not null and not public.officer_sees_committee(p_committee) then
    raise exception 'You can only notify people in your own committee.';
  end if;

  select array_agg(distinct p.id) into v_recipients
  from public.profiles p
  where coalesce(p.membership_status::text, 'active') <> 'suspended'
    and p.id is distinct from v_actor
    and case p_audience
      when 'member' then p.id = p_member
      when 'admins' then p.committee_id = p_committee and p.role in ('chair', 'secretary')
      when 'committee' then p.committee_id = p_committee and coalesce(p.membership_status::text, 'active') = 'active'
      when 'treasurer' then p.committee_id = p_committee and (p.position = 'treasurer' or p.role = 'chair')
      when 'officers' then case
        when v_practice then p.id = (select c.sandbox_owner from public.committees c where c.id = p_committee)
        else p.platform_role = 'officer' and p.sandbox_view is null
      end
      when 'chairs' then p.role = 'chair' and (p_committee is null or p.committee_id = p_committee)
        and (v_practice or not exists (select 1 from public.committees c where c.id = p.committee_id and c.is_sandbox))
      when 'everyone' then p.membership_status = 'active'
        and not exists (select 1 from public.committees c where c.id = p.committee_id and c.is_sandbox)
    end;

  if v_recipients is null then
    return jsonb_build_object('delivered', 0, 'emails', '[]'::jsonb);
  end if;

  v_daily := date_trunc('day', now()) + interval '8 hours';
  if v_daily <= now() then
    v_daily := v_daily + interval '1 day';
  end if;

  for r in
    select p.id, p.email, p.committee_id,
           coalesce(np.in_app, true) as in_app,
           coalesce(np.email, 'instant') as email_pref
    from public.profiles p
    left join public.notification_preferences np on np.user_id = p.id and np.category = p_category
    where p.id = any (v_recipients)
  loop
    if r.in_app or v_mandatory then
      insert into public.notifications (committee_id, recipient_id, type, title, body, href, category, priority, actor_id)
      values (coalesce(p_committee, r.committee_id), r.id, p_type, p_title, p_body, p_href, p_category, p_priority, v_actor);
      v_delivered := v_delivered + 1;
    end if;

    if r.email is not null and (r.email_pref <> 'off' or v_mandatory)
       and r.email not like '%@sandbox.scos.invalid'
       and not v_practice
       and not exists (select 1 from public.committees c where c.id = r.committee_id and c.is_sandbox) then
      insert into public.email_events (committee_id, recipient_id, to_email, subject, template, payload, status, scheduled_for)
      values (
        coalesce(p_committee, r.committee_id), r.id, r.email, coalesce(p_email_subject, 'SCOS: ' || p_title), 'notification',
        jsonb_build_object('title', p_title, 'body', p_body, 'href', p_href, 'category', p_category), 'queued',
        case when r.email_pref = 'daily' and not v_mandatory then v_daily else now() end
      )
      returning id into v_email_id;
      if r.email_pref <> 'daily' or v_mandatory then
        v_emails := v_emails || v_email_id;
      end if;
    end if;
  end loop;

  insert into public.audit_log (actor_id, committee_id, action, entity_type, entity_id, source, meta)
  values (
    v_actor, p_committee, 'notification.send', 'notification', null, case when v_actor is null then 'system' else 'db' end,
    jsonb_build_object('type', p_type, 'category', p_category, 'audience', p_audience, 'recipients', coalesce(array_length(v_recipients, 1), 0), 'title', p_title)
  );

  return jsonb_build_object('delivered', v_delivered, 'emails', to_jsonb(v_emails));
end $$;

-- ---------- leave a practice world ----------
create or replace function public.drop_sandbox_for(p_owner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ids uuid[];
begin
  select array_agg(id) into v_ids from public.committees where is_sandbox and sandbox_owner = p_owner;
  update public.profiles set committee_id = null where committee_id = any (coalesce(v_ids, '{}'));
  update public.committees set sandbox_owner = null where id = any (coalesce(v_ids, '{}'));
  delete from public.committees where id = any (coalesce(v_ids, '{}'));
  delete from auth.users where email like 'practice.' || replace(p_owner::text, '-', '') || '.%@sandbox.scos.invalid';
  update public.profiles set
    committee_id = null, membership_status = 'pending_review', role = 'member', "position" = 'none',
    sandbox_view = null
  where id = p_owner and platform_role is distinct from 'officer';
end $$;
revoke all on function public.drop_sandbox_for(uuid) from public, anon, authenticated;

create or replace function public.claim_member_place(p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_email text; v_place record; v_done uuid;
begin
  select lower(u.email) into v_email from auth.users u where u.id = p_user and u.email_confirmed_at is not null;
  if v_email is null then return null; end if;
  select * into v_place from public.committee_roster r
    where lower(r.email) = v_email and r.status = 'invited'
      and not exists (select 1 from public.committees c where c.id = r.committee_id and c.is_sandbox)
    order by r.created_at limit 1 for update;
  if v_place.id is null then return null; end if;
  if exists (
    select 1 from public.profiles p join public.committees c on c.id = p.committee_id
    where p.id = p_user and c.is_sandbox and c.sandbox_owner = p_user
  ) then
    perform public.drop_sandbox_for(p_user);
  end if;

  update public.profiles set
    committee_id = v_place.committee_id,
    full_name = coalesce(nullif(trim(v_place.full_name), ''), full_name),
    role = v_place.suggested_role,
    "position" = v_place."position",
    joined_date = coalesce(joined_date, current_date),
    membership_status = 'active', status_reason = null, status_changed_at = now(), sandbox_view = null
  where id = p_user and committee_id is null and membership_status = 'pending_review'
  returning committee_id into v_done;
  if v_done is null then return null; end if;

  update public.committee_roster set status = 'claimed', claimed_by = p_user, claimed_at = now() where id = v_place.id;
  update public.membership_requests set
    status = (case when committee_id = v_done then 'approved' else 'rejected' end)::public.membership_request_status, reviewed_at = now()
  where user_id = p_user and status = 'pending';
  return v_done;
end $$;

create or replace function public.claim_officer_place(p_user uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_email text; v_invite uuid;
begin
  select lower(u.email) into v_email from auth.users u where u.id = p_user and u.email_confirmed_at is not null;
  if v_email is null then return false; end if;
  select i.id into v_invite from public.officer_invites i where lower(i.email) = v_email and i.accepted_at is null for update;
  if v_invite is null then return false; end if;
  if exists (
    select 1 from public.profiles p join public.committees c on c.id = p.committee_id
    where p.id = p_user and c.is_sandbox and c.sandbox_owner = p_user
  ) then
    perform public.drop_sandbox_for(p_user);
  end if;

  update public.profiles set
    platform_role = 'officer', role = 'member', "position" = 'none', sandbox_view = null,
    committee_id = (select id from public.committees where slug = 'sc-office'),
    joined_date = coalesce(joined_date, current_date),
    membership_status = 'active', status_reason = null, status_changed_at = now()
  where id = p_user and committee_id is null and membership_status = 'pending_review';
  if not found then return false; end if;

  update public.officer_invites set accepted_at = now() where id = v_invite;
  update public.membership_requests set status = 'rejected', reviewed_at = now() where user_id = p_user and status = 'pending';
  return true;
end $$;

-- ---------- the practice world itself ----------
create or replace function public.sandbox_person(p_owner uuid, p_slot text, p_name text, p_committee uuid, p_role public.committee_role, p_position public.committee_position)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid(); v_email text := 'practice.' || replace(p_owner::text, '-', '') || '.' || p_slot || '@sandbox.scos.invalid';
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change, email_change_token_new)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v_email, '', now(), now(), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name), '', '', '', '');
  insert into public.profiles (id, email, full_name, committee_id, role, position, platform_role, membership_status, joined_date, orientation_completed_at, details_confirmed_at, role_read)
  values (v_id, v_email, p_name, p_committee, p_role, p_position, 'member', 'active', current_date - 80, now(), now(), 'member')
  on conflict (id) do update set committee_id = excluded.committee_id, role = excluded.role, position = excluded.position, membership_status = 'active', full_name = excluded.full_name;
  return v_id;
end $$;
revoke all on function public.sandbox_person(uuid, text, text, uuid, public.committee_role, public.committee_position) from public, anon, authenticated;

create or replace function public.seed_sandbox_records(p_owner uuid, p_committee uuid, p_chair uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_meeting uuid := gen_random_uuid(); v_next uuid := gen_random_uuid(); v_log uuid := gen_random_uuid(); v_fund uuid := gen_random_uuid(); v_cycle uuid;
begin
  insert into public.meetings (id, committee_id, title, scheduled_at, location, status, category, visibility, created_by, chair_id)
  values
    (v_meeting, p_committee, 'Monthly committee meeting', now() - interval '12 days', 'Practice room', 'completed', 'general', 'committee', p_chair, p_chair),
    (v_next, p_committee, 'Planning the next outreach', now() + interval '5 days', 'Practice room', 'scheduled', 'general', 'committee', p_chair, p_chair);
  insert into public.attendance (meeting_id, member_id, status, marked_via)
  values (v_meeting, p_chair, 'present', 'button'), (v_meeting, p_member, 'present', 'button');

  insert into public.activities (id, committee_id, title, date, category, description, duration_minutes, location, participation_type, created_by, lifecycle_status)
  values (v_log, p_committee, 'School visit', current_date - 6, 'Outreach', 'A practice visit, with the hours already written up.', 90, 'A nearby school', 'on_ground', p_member, 'logged');
  insert into public.activity_participants (activity_id, member_id, claimed_minutes, approved_minutes)
  values (v_log, p_member, 90, 90);

  insert into public.finance_entries (committee_id, campaign, entry_type, amount, currency, note, created_by)
  values
    (p_committee, 'Practice term', 'in', 400, 'USD', 'Opening balance for the practice ledger', p_chair),
    (p_committee, 'Practice term', 'out', 45, 'USD', 'Printing for the school visit', p_chair);

  insert into public.committee_contacts (committee_id, full_name, title, email)
  values (p_committee, 'Practice Chair', 'Chair', 'chair.' || replace(p_committee::text, '-', '') || '@sandbox.scos.invalid');

  insert into public.officer_requests (committee_id, author_id, author_name, kind, title, details, status)
  values (p_committee, p_chair, 'Practice Chair', 'idea', 'A shared noticeboard for visits', 'The practice committee wants one place to record who they visited and who to follow up.', 'open');

  insert into public.funding_requests (id, committee_id, author_id, author_name, title, goal, audience, place, programme_on, half_year, status, asked, sent_by, sent_at)
  values (v_fund, p_committee, p_chair, 'Practice Chair', 'Transport for the school visit', 'Cover the bus fare for members going to the practice school visit.', 'Students at the school', 'Practice campus', current_date + 10, public.half_year(current_date), 'sent', 80, p_chair, now());
  insert into public.funding_lines (request_id, item, quantity, unit_cost, usd, sort)
  values (v_fund, 'Bus fare', 8, 10, 80, 1);

  select id into v_cycle from public.awareness_cycles order by created_at desc limit 1;
  if v_cycle is not null then
    insert into public.awareness_reports (cycle_id, committee_id, status, submitted_at)
    values (v_cycle, p_committee, 'submitted', now() - interval '2 days')
    on conflict (cycle_id, committee_id) do nothing;
  end if;
end $$;
revoke all on function public.seed_sandbox_records(uuid, uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.enter_sandbox()
returns text language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  v_tag text;
  v_home uuid;
  v_other uuid;
  v_chair uuid;
  v_member uuid;
  v_other_chair uuid;
  v_other_member uuid;
begin
  select * into me from public.profiles where id = auth.uid() for update;
  if me.id is null then raise exception 'Sign in first.'; end if;
  if me.platform_role = 'officer' then raise exception 'SC Officers already have the live desk.'; end if;
  if exists (select 1 from public.committees c where c.id = me.committee_id and c.is_sandbox and c.sandbox_owner = me.id) then
    return 'open';
  end if;
  if me.membership_status <> 'pending_review' or me.committee_id is not null then
    raise exception 'You already belong to a committee.';
  end if;

  v_tag := left(replace(me.id::text, '-', ''), 8);
  insert into public.committees (slug, name, location, chair_name, secretary_name, semester_start, semester_end, is_active, is_public, is_placeholder, is_sandbox, sandbox_owner, city, country, status)
  values
    ('sandbox-' || v_tag || '-accra', 'Practice Accra ' || v_tag, 'Practice', 'Practice Chair', 'Practice Secretary',
      (date_trunc('month', current_date) - interval '2 months')::date, (date_trunc('month', current_date) + interval '3 months')::date,
      false, false, false, true, me.id, 'Accra', 'Ghana', 'active'),
    ('sandbox-' || v_tag || '-lagos', 'Practice Lagos ' || v_tag, 'Practice', 'Practice Chair', 'Practice Secretary',
      (date_trunc('month', current_date) - interval '2 months')::date, (date_trunc('month', current_date) + interval '3 months')::date,
      false, false, false, true, me.id, 'Lagos', 'Nigeria', 'active')
  ;
  select id into v_home from public.committees where slug = 'sandbox-' || v_tag || '-accra';
  select id into v_other from public.committees where slug = 'sandbox-' || v_tag || '-lagos';

  v_chair := public.sandbox_person(me.id, 'accra-chair', 'Amina Practice', v_home, 'chair', 'none');
  perform public.sandbox_person(me.id, 'accra-secretary', 'Kwame Practice', v_home, 'secretary', 'none');
  perform public.sandbox_person(me.id, 'accra-treasurer', 'Fatima Practice', v_home, 'member', 'treasurer');
  v_member := public.sandbox_person(me.id, 'accra-member', 'Yusuf Practice', v_home, 'member', 'none');
  v_other_chair := public.sandbox_person(me.id, 'lagos-chair', 'Mariam Practice', v_other, 'chair', 'none');
  perform public.sandbox_person(me.id, 'lagos-secretary', 'Ibrahim Practice', v_other, 'secretary', 'none');
  v_other_member := public.sandbox_person(me.id, 'lagos-member', 'Zainab Practice', v_other, 'member', 'none');

  perform public.seed_sandbox_records(me.id, v_home, v_chair, v_member);
  perform public.seed_sandbox_records(me.id, v_other, v_other_chair, v_other_member);

  update public.profiles set
    committee_id = v_home, membership_status = 'active', role = 'member', "position" = 'none',
    sandbox_view = 'member', joined_date = coalesce(joined_date, current_date),
    orientation_completed_at = coalesce(orientation_completed_at, now()),
    details_confirmed_at = coalesce(details_confirmed_at, now()),
    role_read = 'member', platform_role = 'member'
  where id = me.id;
  return 'opened';
end $$;

create or replace function public.switch_sandbox_role(p_view text)
returns text language plpgsql security definer set search_path = public as $$
declare me public.profiles; v_home uuid; v_chair uuid;
begin
  if p_view not in ('member', 'chair', 'secretary', 'treasurer', 'officer') then raise exception 'Choose a practice role.'; end if;
  select * into me from public.profiles where id = auth.uid() for update;
  select c.id into v_home from public.committees c where c.is_sandbox and c.sandbox_owner = me.id and c.slug like '%-accra';
  if me.id is null or v_home is null then raise exception 'Open the practice committee first.'; end if;

  -- Keep one chair and one secretary in the practice committee while the visitor tries that job.
  update public.profiles set role = 'chair', "position" = 'none'
  where committee_id = v_home and email like 'practice.' || replace(me.id::text, '-', '') || '.accra-chair@sandbox.scos.invalid';
  update public.profiles set role = 'secretary', "position" = 'none'
  where committee_id = v_home and email like 'practice.' || replace(me.id::text, '-', '') || '.accra-secretary@sandbox.scos.invalid';
  update public.profiles set role = 'member', "position" = 'treasurer'
  where committee_id = v_home and email like 'practice.' || replace(me.id::text, '-', '') || '.accra-treasurer@sandbox.scos.invalid';

  if p_view = 'chair' then
    update public.profiles set role = 'member' where committee_id = v_home and role = 'chair' and id <> me.id;
    update public.profiles set committee_id = v_home, role = 'chair', "position" = 'none', sandbox_view = 'chair', role_read = 'chair+member' where id = me.id;
  elsif p_view = 'secretary' then
    update public.profiles set role = 'member' where committee_id = v_home and role = 'secretary' and id <> me.id;
    update public.profiles set committee_id = v_home, role = 'secretary', "position" = 'none', sandbox_view = 'secretary', role_read = 'secretary+member' where id = me.id;
  elsif p_view = 'treasurer' then
    update public.profiles set "position" = 'none' where committee_id = v_home and "position" = 'treasurer' and id <> me.id;
    update public.profiles set committee_id = v_home, role = 'member', "position" = 'treasurer', sandbox_view = 'treasurer', role_read = 'treasurer+member' where id = me.id;
  elsif p_view = 'officer' then
    update public.profiles set committee_id = v_home, role = 'member', "position" = 'none', sandbox_view = 'officer', role_read = 'officer', platform_role = 'member' where id = me.id;
  else
    update public.profiles set committee_id = v_home, role = 'member', "position" = 'none', sandbox_view = 'member', role_read = 'member' where id = me.id;
  end if;
  return p_view;
end $$;

create or replace function public.reset_sandbox()
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_view text;
begin
  select sandbox_view into v_view from public.profiles where id = me;
  if not exists (select 1 from public.committees where is_sandbox and sandbox_owner = me) then
    raise exception 'Open the practice committee first.';
  end if;
  perform public.drop_sandbox_for(me);
  update public.profiles set membership_status = 'pending_review', committee_id = null, sandbox_view = null where id = me;
  perform public.enter_sandbox();
  if v_view is not null and v_view <> 'member' then perform public.switch_sandbox_role(v_view); end if;
  return 'reset';
end $$;

create or replace function public.leave_sandbox()
returns text language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.committees where is_sandbox and sandbox_owner = auth.uid()) then
    raise exception 'You are not in a practice committee.';
  end if;
  perform public.drop_sandbox_for(auth.uid());
  return 'left';
end $$;

revoke all on function public.enter_sandbox(), public.switch_sandbox_role(text), public.reset_sandbox(), public.leave_sandbox() from public, anon;
grant execute on function public.enter_sandbox(), public.switch_sandbox_role(text), public.reset_sandbox(), public.leave_sandbox() to authenticated;

revoke all on function public.answer_request(uuid, text, text), public.take_issue(uuid, uuid), public.reply_issue(uuid, text, text),
  public.decide_funding(uuid, text, jsonb, text, timestamptz), public.review_funding_report(uuid, boolean, numeric, text),
  public.decide_service_form(uuid, text, jsonb, text, text, timestamptz), public.confirm_service_form(uuid),
  public.transfer_member(uuid, uuid, text), public.reopen_semester(uuid, text), public.send_announcement(jsonb)
  from public, anon;
grant execute on function public.answer_request(uuid, text, text), public.take_issue(uuid, uuid), public.reply_issue(uuid, text, text),
  public.decide_funding(uuid, text, jsonb, text, timestamptz), public.review_funding_report(uuid, boolean, numeric, text),
  public.decide_service_form(uuid, text, jsonb, text, text, timestamptz), public.confirm_service_form(uuid),
  public.transfer_member(uuid, uuid, text), public.reopen_semester(uuid, text), public.send_announcement(jsonb)
  to authenticated;


