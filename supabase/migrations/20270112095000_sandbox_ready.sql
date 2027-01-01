-- Practice visitors need hours, a meeting to answer, and an Awareness Month of
-- their own. A practice cycle must not become the live programme's latest month.

alter table public.awareness_cycles
  add column if not exists sandbox_owner uuid references public.profiles (id) on delete cascade;

create index if not exists idx_awareness_cycles_sandbox_owner
  on public.awareness_cycles (sandbox_owner) where sandbox_owner is not null;

drop policy if exists "authenticated read awareness cycles" on public.awareness_cycles;
create policy "authenticated read awareness cycles"
on public.awareness_cycles for select
to authenticated
using (
  (
    sandbox_owner is null
    and not exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.sandbox_view is not null
    )
  )
  or sandbox_owner = (select auth.uid())
);

-- Seed writes a submitted practice report while the visitor is signed in.
create or replace function public.guard_awareness_signoff()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_sc_officer() or current_setting('scos.sandbox', true) = 'on' then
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

create or replace function public.programme_months(p_committee uuid default null, p_months int default 6)
returns table (month date, minutes_claimed bigint, logs bigint, meetings_held bigint, attendance_present bigint, attendance_expected bigint)
language sql stable security definer set search_path = public as $$
  with allowed as (
    select 1 where auth.uid() is not null
      and (
        (p_committee is null and (public.is_sc_officer() or public.is_sandbox_officer()))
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

create or replace function public.seed_sandbox_records(p_owner uuid, p_committee uuid, p_chair uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_meeting uuid := gen_random_uuid();
  v_next uuid := gen_random_uuid();
  v_log uuid := gen_random_uuid();
  v_fund uuid := gen_random_uuid();
  v_cycle uuid;
  v_home boolean;
begin
  insert into public.meetings (id, committee_id, title, scheduled_at, ends_at, location, status, category, visibility, created_by, chair_id)
  values
    (v_meeting, p_committee, 'Monthly committee meeting', now() - interval '12 days', now() - interval '12 days' + interval '90 minutes', 'Practice room', 'completed', 'general', 'committee', p_chair, p_chair),
    (v_next, p_committee, 'Planning the next outreach', now() + interval '5 days', now() + interval '5 days' + interval '90 minutes', 'Practice room', 'scheduled', 'general', 'committee', p_chair, p_chair);

  -- Closing writes the meeting hours. The insert alone does not.
  update public.meetings
  set opened_at = scheduled_at, closed_at = ends_at
  where id = v_meeting;

  insert into public.attendance (meeting_id, member_id, status, marked_via)
  values (v_meeting, p_chair, 'present', 'button'), (v_meeting, p_member, 'present', 'button');

  insert into public.meeting_participants (meeting_id, profile_id, role, rsvp, invited_by)
  select m.id, p.id,
    case p.role when 'chair' then 'chair' when 'secretary' then 'secretary' else 'member' end,
    case when m.status = 'completed' then 'accepted' else 'pending' end,
    p_chair
  from public.meetings m
  join public.profiles p on p.committee_id = m.committee_id and p.membership_status = 'active'
  where m.id in (v_meeting, v_next)
  on conflict (meeting_id, profile_id) do nothing;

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

  select id into v_cycle from public.awareness_cycles where sandbox_owner = p_owner;
  if v_cycle is null then
    insert into public.awareness_cycles (title, starts_on, ends_on, deadline, theme, sandbox_owner, opened_by)
    values (
      'Practice Awareness Month',
      (date_trunc('month', current_date) - interval '1 month')::date,
      (date_trunc('month', current_date) + interval '1 month')::date,
      now() + interval '21 days',
      'Practice',
      p_owner,
      p_owner
    )
    returning id into v_cycle;
  end if;

  select slug like '%-accra' into v_home from public.committees where id = p_committee;
  insert into public.awareness_reports (cycle_id, committee_id, status, submitted_at)
  values (v_cycle, p_committee, (case when v_home then 'draft' else 'submitted' end)::public.awareness_report_status, case when v_home then null else now() - interval '2 days' end)
  on conflict (cycle_id, committee_id) do nothing;

  insert into public.awareness_entries (cycle_id, committee_id, author_id, kind, title, happened_on, description, place, status)
  values (
    v_cycle, p_committee, p_member, 'team_activity', 'School visit', current_date - 6,
    'Members spoke with students about IOU and left flyers at the school office.',
    'A nearby school', 'draft'
  );
end $$;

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
  v_log uuid := gen_random_uuid();
begin
  perform set_config('scos.sandbox', 'on', true);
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
      false, false, false, true, me.id, 'Lagos', 'Nigeria', 'active');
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

  insert into public.meeting_participants (meeting_id, profile_id, role, rsvp, invited_by)
  select m.id, me.id, 'member', case when m.status = 'completed' then 'accepted' else 'pending' end, v_chair
  from public.meetings m
  where m.committee_id = v_home
  on conflict (meeting_id, profile_id) do nothing;

  insert into public.activities (id, committee_id, title, date, category, description, duration_minutes, location, participation_type, created_by, lifecycle_status)
  values (v_log, v_home, 'Helped at the school visit', current_date - 4, 'Outreach', 'A practice log of your own, so the logbook is not empty.', 60, 'A nearby school', 'on_ground', me.id, 'logged');
  insert into public.activity_participants (activity_id, member_id, claimed_minutes, approved_minutes)
  values (v_log, me.id, 60, 60);

  return 'opened';
end $$;

create or replace function public.drop_sandbox_for(p_owner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ids uuid[];
begin
  perform set_config('scos.sandbox', 'on', true);
  select array_agg(id) into v_ids from public.committees where is_sandbox and sandbox_owner = p_owner;
  update public.profiles set committee_id = null where committee_id = any (coalesce(v_ids, '{}'));
  update public.committees set sandbox_owner = null where id = any (coalesce(v_ids, '{}'));
  delete from public.committees where id = any (coalesce(v_ids, '{}'));
  delete from public.awareness_cycles where sandbox_owner = p_owner;
  delete from auth.users where email like 'practice.' || replace(p_owner::text, '-', '') || '.%@sandbox.scos.invalid';
  update public.profiles set
    committee_id = null, membership_status = 'pending_review', role = 'member', "position" = 'none',
    sandbox_view = null
  where id = p_owner and platform_role is distinct from 'officer';
end $$;
