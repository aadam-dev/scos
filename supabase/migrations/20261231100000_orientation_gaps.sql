-- What IOU's orientation document asks of a Student Committee and SCOS did not cover:
-- requests to the SC Officers, All Rep meetings, member rewards, writing longer than
-- a day, the two positions a new member would like, and committees with branches.
-- Everything here is changed through the functions below, never directly.

-- ── Logs: writing for IOU can count for up to 36 hours ───────────────────────
create or replace function public.guard_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_admin boolean;
  v_from text;
  v_to text;
  v_edited boolean;
begin
  -- The seed, crons and migrations. People always have an id.
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  v_admin := public.can_admin_committee(coalesce(old.committee_id, new.committee_id)) and public.is_committee_admin();

  if tg_op = 'INSERT' then
    if new.lifecycle_status not in ('draft', 'logged') or new.submitted_to_iou_at is not null or new.sent_without_evidence_reason is not null then
      raise exception 'A new log starts with the committee, not with IOU.';
    end if;
    if new.duration_minutes < 1 or new.duration_minutes > (case when new.category in ('IOU Insights article', 'Research paper or book') then 2160 else 1440 end) then
      raise exception 'One log covers a single day, so up to 24 hours. Writing for IOU can be up to 36.';
    end if;
    if new.date > current_date + 1 then
      raise exception 'Log it once it has happened.';
    end if;
    if public.semester_closed(new.committee_id, new.date) then
      raise exception 'That semester is closed, so nothing can be added to it.';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.lifecycle_status in ('submitted_to_iou', 'iou_reviewed') then
      raise exception 'This log is with IOU, so it cannot be removed.';
    end if;
    if public.semester_closed(old.committee_id, old.date) then
      raise exception 'That semester is closed, so its logs cannot be removed.';
    end if;
    return old;
  end if;

  v_from := old.lifecycle_status::text;
  v_to := new.lifecycle_status::text;
  v_edited := row (old.title, old.date, old.category, old.description, old.duration_minutes, old.location, old.participation_type, old.expected_minutes)
    is distinct from row (new.title, new.date, new.category, new.description, new.duration_minutes, new.location, new.participation_type, new.expected_minutes);

  if new.committee_id is distinct from old.committee_id or new.created_by is distinct from old.created_by then
    raise exception 'A log stays with the person and committee that wrote it.';
  end if;
  if v_edited and v_from in ('submitted_to_iou', 'iou_reviewed') then
    raise exception 'This log is with IOU. Take it back before changing it.';
  end if;
  if v_edited and (public.semester_closed(old.committee_id, old.date) or public.semester_closed(new.committee_id, new.date)) then
    raise exception 'That semester is closed, so its logs cannot be changed.';
  end if;

  if not v_admin and (
    (v_from <> v_to and not (v_from in ('draft', 'logged') and v_to in ('draft', 'logged')))
    or new.sent_without_evidence_reason is distinct from old.sent_without_evidence_reason
    or new.submitted_to_iou_at is distinct from old.submitted_to_iou_at
    or new.exported_at is distinct from old.exported_at
    or new.external_review_notes is distinct from old.external_review_notes
  ) then
    raise exception 'Only your chair or secretary moves a log on to IOU.';
  end if;

  if v_from <> v_to then
    if not (v_from || '>' || v_to) = any (array[
      'draft>logged', 'logged>draft', 'logged>exported', 'exported>logged',
      'logged>submitted_to_iou', 'exported>submitted_to_iou', 'submitted_to_iou>logged',
      'submitted_to_iou>iou_reviewed', 'iou_reviewed>submitted_to_iou'
    ]) then
      raise exception 'A log goes to IOU before it can be reviewed there.';
    end if;
    if v_to = 'submitted_to_iou' and v_from <> 'iou_reviewed' then
      new.sent_without_evidence_reason := nullif(trim(coalesce(new.sent_without_evidence_reason, '')), '');
      if not exists (select 1 from public.activity_media m where m.activity_id = new.id)
        and not exists (select 1 from public.documents d where d.entity_type = 'activity' and d.entity_id = new.id and d.deleted_at is null) then
        if coalesce(length(new.sent_without_evidence_reason), 0) < 5 then
          raise exception 'IOU asks for evidence. Add a photo or file, or say why there is none.';
        end if;
      else
        new.sent_without_evidence_reason := null;
      end if;
      new.submitted_to_iou_at := now();
    elsif v_to = 'logged' then
      new.submitted_to_iou_at := null;
      new.sent_without_evidence_reason := null;
    end if;
  end if;
  return new;
end;
$$;

/** IOU's half-year, as the hours log already names it: 2026-S2. */
create or replace function public.half_year(p_on date)
returns text language sql immutable set search_path = public as $$
  select to_char(p_on, 'YYYY') || '-S' || case when extract(month from p_on) <= 6 then '1' else '2' end
$$;

create or replace function public.note_in_audit(p_action text, p_type text, p_id uuid, p_committee uuid, p_subject uuid, p_meta jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (actor_id, action, entity_type, entity_id, committee_id, subject_id, source, meta)
  values (auth.uid(), p_action, p_type, p_id, p_committee, p_subject, 'app', jsonb_strip_nulls(p_meta))
$$;

-- ── Joining: the two positions someone would like ────────────────────────────
alter table public.membership_requests add column positions text[] not null default '{}'
  check (cardinality(positions) <= 2);

-- ── Requests to the SC Officers ──────────────────────────────────────────────
create table public.officer_requests (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  kind text not null check (kind in ('speaker', 'funding', 'issue', 'idea')),
  title text not null check (length(title) between 3 and 160),
  details text not null check (length(details) between 10 and 4000),
  amount numeric(12, 2) check (amount > 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  needed_by date,
  status text not null default 'open' check (status in ('open', 'approved', 'declined', 'answered', 'withdrawn')),
  reply text check (length(reply) <= 2000),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind <> 'funding' or (amount is not null and currency is not null))
);
create index officer_requests_committee_idx on public.officer_requests (committee_id, created_at desc);
create index officer_requests_open_idx on public.officer_requests (created_at) where status = 'open';
alter table public.officer_requests enable row level security;
revoke all on public.officer_requests from public, anon, authenticated;
grant select on public.officer_requests to authenticated;
-- An issue can be personal, so other members never see it.
create policy "requests read" on public.officer_requests for select to authenticated using (
  (select public.is_sc_officer())
  or author_id = (select auth.uid())
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
);

create or replace function public.send_request(p_kind text, p_title text, p_details text, p_amount numeric default null, p_currency text default null, p_needed_by date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare me public.profiles; v uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or not public.is_active_member() or me.committee_id is null then raise exception 'Join a committee first.' using errcode = '42501'; end if;
  if p_kind not in ('speaker', 'funding', 'issue', 'idea') then raise exception 'Pick what this is about.' using errcode = 'P0001'; end if;
  if p_kind in ('speaker', 'funding') and not (public.is_committee_admin() or (p_kind = 'funding' and me.position = 'treasurer')) then
    raise exception 'Your chair or secretary sends this one.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.officer_requests where author_id = me.id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That is a lot of requests for one day. Send the rest tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.officer_requests (committee_id, author_id, author_name, kind, title, details, amount, currency, needed_by)
  values (me.committee_id, me.id, me.full_name, p_kind, trim(p_title), trim(p_details), case when p_kind = 'funding' then p_amount end, case when p_kind = 'funding' then upper(p_currency) end, p_needed_by)
  returning id into v;
  perform public.note_in_audit('request.sent', 'officer_request', v, me.committee_id, me.id, jsonb_build_object('kind', p_kind, 'title', case when p_kind <> 'issue' then trim(p_title) end));
  return v;
end $$;

create or replace function public.withdraw_request(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.officer_requests;
begin
  select * into r from public.officer_requests where id = p_request and author_id = auth.uid() for update;
  if not found then raise exception 'Only the person who sent it can take it back.' using errcode = '42501'; end if;
  if r.status <> 'open' then raise exception 'This has already been answered.' using errcode = 'P0001'; end if;
  update public.officer_requests set status = 'withdrawn' where id = r.id;
  perform public.note_in_audit('request.withdrawn', 'officer_request', r.id, r.committee_id, r.author_id, jsonb_build_object('kind', r.kind));
end $$;

create or replace function public.answer_request(p_request uuid, p_status text, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.officer_requests; v_reply text := nullif(trim(coalesce(p_reply, '')), '');
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can answer requests.' using errcode = '42501'; end if;
  select * into r from public.officer_requests where id = p_request for update;
  if not found or r.status = 'withdrawn' then raise exception 'This request was taken back.' using errcode = 'P0001'; end if;
  if r.author_id = auth.uid() then raise exception 'Another SC Officer has to answer your own request.' using errcode = 'P0001'; end if;
  if r.status <> 'open' then raise exception 'This has already been answered.' using errcode = 'P0001'; end if;
  if not (p_status = 'answered' and r.kind in ('issue', 'idea') or p_status in ('approved', 'declined') and r.kind in ('speaker', 'funding')) then
    raise exception 'That answer does not fit this request.' using errcode = 'P0001';
  end if;
  if p_status <> 'approved' and v_reply is null then raise exception 'Write a reply, so they know why.' using errcode = 'P0001'; end if;
  update public.officer_requests set status = p_status, reply = v_reply, decided_by = auth.uid(), decided_at = now() where id = r.id;
  perform public.note_in_audit('request.' || p_status, 'officer_request', r.id, r.committee_id, r.author_id, jsonb_build_object('kind', r.kind, 'title', case when r.kind <> 'issue' then r.title end));
end $$;

-- ── All Rep meetings ─────────────────────────────────────────────────────────
create table public.rep_meetings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 3 and 160),
  starts_at timestamptz not null,
  link text check (link ~ '^https://' and length(link) <= 500),
  agenda text check (length(agenda) <= 4000),
  created_by uuid references public.profiles (id) on delete set null,
  opened_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.rep_meeting_codes (
  meeting_id uuid primary key references public.rep_meetings (id) on delete cascade,
  code text not null
);
create table public.rep_attendance (
  meeting_id uuid not null references public.rep_meetings (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  committee_id uuid references public.committees (id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (meeting_id, profile_id)
);
create index rep_attendance_profile_idx on public.rep_attendance (profile_id);
alter table public.rep_meetings enable row level security;
alter table public.rep_meeting_codes enable row level security;
alter table public.rep_attendance enable row level security;
revoke all on public.rep_meetings, public.rep_meeting_codes, public.rep_attendance from public, anon, authenticated;
grant select on public.rep_meetings, public.rep_meeting_codes, public.rep_attendance to authenticated;
create policy "rep meetings read" on public.rep_meetings for select to authenticated using ((select public.is_active_member()) or (select public.is_sc_officer()));
create policy "rep codes read" on public.rep_meeting_codes for select to authenticated using ((select public.is_sc_officer()));
create policy "rep attendance read" on public.rep_attendance for select to authenticated using (
  (select public.is_sc_officer()) or profile_id = (select auth.uid())
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
);

create or replace function public.plan_rep_meeting(p_title text, p_starts timestamptz, p_link text, p_agenda text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can plan an All Rep meeting.' using errcode = '42501'; end if;
  insert into public.rep_meetings (title, starts_at, link, agenda, created_by) values (trim(p_title), p_starts, nullif(trim(p_link), ''), nullif(trim(p_agenda), ''), auth.uid()) returning id into v;
  perform public.note_in_audit('rep_meeting.planned', 'rep_meeting', v, null, null, jsonb_build_object('title', trim(p_title)));
  return v;
end $$;

/** open makes the code, close ends check-in, cancel removes a meeting nobody has checked in to. */
create or replace function public.move_rep_meeting(p_meeting uuid, p_to text)
returns void language plpgsql security definer set search_path = public as $$
declare m public.rep_meetings; v_code text := ''; v_bytes bytea; i int;
  v_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can run an All Rep meeting.' using errcode = '42501'; end if;
  select * into m from public.rep_meetings where id = p_meeting for update;
  if not found then raise exception 'Meeting not found.' using errcode = 'P0001'; end if;
  if p_to = 'open' then
    if m.opened_at is not null and m.closed_at is null then return; end if;
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    -- Skips the two bytes of a UUID that are not random.
    foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop v_code := v_code || substr(v_letters, get_byte(v_bytes, i) % 32 + 1, 1); end loop;
    insert into public.rep_meeting_codes values (m.id, v_code) on conflict (meeting_id) do update set code = excluded.code;
    update public.rep_meetings set opened_at = coalesce(opened_at, now()), closed_at = null where id = m.id;
  elsif p_to = 'close' then
    if m.opened_at is null then raise exception 'Open check-in first.' using errcode = 'P0001'; end if;
    update public.rep_meetings set closed_at = now() where id = m.id and closed_at is null;
    delete from public.rep_meeting_codes where meeting_id = m.id;
  elsif p_to = 'cancel' then
    if exists (select 1 from public.rep_attendance where meeting_id = m.id) then raise exception 'People have checked in, so this meeting stays.' using errcode = 'P0001'; end if;
    delete from public.rep_meetings where id = m.id;
  else raise exception 'Unknown step.' using errcode = 'P0001'; end if;
  perform public.note_in_audit('rep_meeting.' || p_to, 'rep_meeting', m.id, null, null, jsonb_build_object('title', m.title));
end $$;

create or replace function public.check_in_rep_meeting(p_meeting uuid, p_code text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or not public.is_active_member() then raise exception 'Only active members can check in.' using errcode = '42501'; end if;
  if not exists (select 1 from public.rep_meetings where id = p_meeting and opened_at is not null and closed_at is null) then
    raise exception 'Check-in is not open.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.rep_meeting_codes where meeting_id = p_meeting and code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))) then
    raise exception 'That is not the code. Check it on the screen and try again.' using errcode = 'P0001';
  end if;
  insert into public.rep_attendance (meeting_id, profile_id, committee_id) values (p_meeting, me.id, me.committee_id) on conflict do nothing;
end $$;

-- ── Member rewards ───────────────────────────────────────────────────────────
-- Stage 1 is a member's first six months, stage 2 is months seven to twelve.
create table public.reward_checks (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  stage integer not null check (stage in (1, 2)),
  item text not null check (item in ('awareness', 'role', 'active')),
  confirmed_by uuid references public.profiles (id) on delete set null,
  confirmed_at timestamptz not null default now(),
  primary key (profile_id, stage, item)
);
create table public.reward_claims (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id) on delete set null,
  person_name text not null,
  committee_id uuid references public.committees (id) on delete set null,
  stage integer not null check (stage in (1, 2)),
  reward text not null check (reward in ('id_card', 'office_365', 'skills_workshop', 'dawah_training', 'semester_25', 'ilm_50', 'appreciation', 'darussalam', 'insights_feature')),
  half_year text not null,
  status text not null default 'claimed' check (status in ('claimed', 'confirmed', 'sent', 'given', 'declined')),
  note text check (length(note) <= 500),
  claimed_at timestamptz not null default now(),
  moved_at timestamptz
);
create unique index reward_claims_once_idx on public.reward_claims (profile_id, (case when reward = 'ilm_50' then 'semester_25' else reward end)) where status <> 'declined';
create index reward_claims_places_idx on public.reward_claims (half_year, reward);
create index reward_claims_committee_idx on public.reward_claims (committee_id);
alter table public.reward_checks enable row level security;
alter table public.reward_claims enable row level security;
revoke all on public.reward_checks, public.reward_claims from public, anon, authenticated;
grant select on public.reward_checks, public.reward_claims to authenticated;

/** May the caller see this person's progress? Themselves, their chair or secretary, or an officer. */
create or replace function public.can_see_rewards(p_profile uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (p_profile = auth.uid() or public.is_sc_officer() or (public.is_committee_admin() and exists (
    select 1 from public.profiles where id = p_profile and committee_id = public.current_user_committee_id())))
$$;
create policy "reward checks read" on public.reward_checks for select to authenticated using (public.can_see_rewards(profile_id));
create policy "reward claims read" on public.reward_claims for select to authenticated using (
  (select public.is_sc_officer()) or profile_id = (select auth.uid())
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
);

/** The rules themselves, on plain numbers, so their edges can be tested. */
create or replace function public.reward_items(p_stage integer, f jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'meetings', (f ->> 'held')::int > 0 and (f ->> 'missed')::int = 0 and (f ->> 'excused')::int <= 3,
    'rep_meetings', (f ->> 'rep')::int >= 2,
    'hours', (f ->> 'minutes')::int >= case p_stage when 1 then 36 else 72 end * 60,
    'awareness', (f ->> 'awareness')::boolean, 'role', (f ->> 'role')::boolean, 'active', (f ->> 'active')::boolean
  ) || case when p_stage = 2 then jsonb_build_object('masjids', (f ->> 'masjids')::int >= 4, 'on_ground', (f ->> 'on_ground')::int >= 1, 'online', (f ->> 'online')::int >= 1) else '{}'::jsonb end
$$;

create or replace function public.reward_facts(p_profile uuid, p_stage integer)
returns jsonb language sql stable security definer set search_path = public as $$
  with p as (
    select id, committee_id, joined_date::date as joined,
      (joined_date::date + case p_stage when 1 then interval '0' else interval '6 months' end)::date as from_day,
      (joined_date::date + case p_stage when 1 then interval '6 months' else interval '12 months' end)::date as to_day
    from public.profiles where id = p_profile
  ), met as (
    select count(*) as held, count(*) filter (where a.status = 'excused') as excused, count(*) filter (where a.status not in ('present', 'excused')) as missed
    from p join public.attendance a on a.member_id = p.id join public.meetings m on m.id = a.meeting_id and m.committee_id = p.committee_id
    where m.closed_at is not null and m.scheduled_at::date >= p.from_day and m.scheduled_at::date < p.to_day
  ), logs as (
    -- Only what IOU has reviewed counts.
    select a.category, a.location, a.date, ap.claimed_minutes as minutes
    from p join public.activity_participants ap on ap.member_id = p.id join public.activities a on a.id = ap.activity_id
    where a.lifecycle_status = 'iou_reviewed' and a.date >= p.joined and a.date < p.to_day
  )
  select jsonb_build_object(
    'joined', p.joined, 'from', p.from_day, 'to', p.to_day, 'started', current_date >= p.from_day,
    'held', met.held, 'excused', met.excused, 'missed', met.missed,
    'rep', (select count(*) from public.rep_attendance r join public.rep_meetings m on m.id = r.meeting_id where r.profile_id = p.id and m.starts_at::date >= p.from_day and m.starts_at::date < p.to_day),
    'minutes', (select coalesce(sum(minutes), 0) from logs),
    'masjids', (select count(distinct lower(trim(location))) from logs where category = 'Flyer drop' and date >= p.from_day),
    'on_ground', (select count(*) from logs where date >= p.from_day and category in ('Booth at a fair or conference', 'IOU info session', 'Programme with a speaker', 'Presentation about IOU', 'Other on-ground event')),
    'online', (select count(*) from logs where date >= p.from_day and category = 'Approved online event'),
    'awareness', exists (select 1 from public.reward_checks c where c.profile_id = p.id and c.stage = p_stage and c.item = 'awareness'),
    'role', exists (select 1 from public.reward_checks c where c.profile_id = p.id and c.stage = p_stage and c.item = 'role'),
    'active', exists (select 1 from public.reward_checks c where c.profile_id = p.id and c.stage = p_stage and c.item = 'active')
  ) from p, met
$$;

create or replace function public.reward_progress(p_profile uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare f1 jsonb; f2 jsonb;
begin
  if not public.can_see_rewards(p_profile) then raise exception 'You can only see your own rewards.' using errcode = '42501'; end if;
  f1 := public.reward_facts(p_profile, 1);
  f2 := public.reward_facts(p_profile, 2);
  return jsonb_build_array(jsonb_build_object('stage', 1, 'facts', f1, 'items', public.reward_items(1, f1)), jsonb_build_object('stage', 2, 'facts', f2, 'items', public.reward_items(2, f2)));
end $$;

/** Places left this half-year for the rewards IOU limits. */
create or replace function public.reward_places()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'semester_or_course', greatest(0, 50 - count(*) filter (where reward in ('semester_25', 'ilm_50'))),
    'darussalam', greatest(0, 150 - count(*) filter (where reward = 'darussalam')))
  from public.reward_claims where half_year = public.half_year(current_date) and status in ('confirmed', 'sent', 'given')
$$;

/** The chair or secretary confirms the three things SCOS can't count. */
create or replace function public.confirm_reward_item(p_profile uuid, p_stage integer, p_item text, p_yes boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_committee uuid;
begin
  select committee_id into v_committee from public.profiles where id = p_profile;
  if not found or not (public.is_sc_officer() or (public.is_active_member() and public.is_committee_admin() and v_committee = public.current_user_committee_id())) then
    raise exception 'Only this member''s chair or secretary can confirm that.' using errcode = '42501';
  end if;
  if p_profile = auth.uid() then raise exception 'Someone else has to confirm this for you.' using errcode = 'P0001'; end if;
  if p_yes then
    insert into public.reward_checks (profile_id, stage, item, confirmed_by) values (p_profile, p_stage, p_item, auth.uid()) on conflict do nothing;
  else
    delete from public.reward_checks where profile_id = p_profile and stage = p_stage and item = p_item;
  end if;
  if found then perform public.note_in_audit(case when p_yes then 'reward.item_confirmed' else 'reward.item_cleared' end, 'reward', p_profile, v_committee, p_profile, jsonb_build_object('item', p_item, 'stage', p_stage)); end if;
end $$;

create or replace function public.claim_reward(p_reward text)
returns void language plpgsql security definer set search_path = public as $$
declare me public.profiles; v_stage int := case when p_reward in ('id_card', 'office_365', 'skills_workshop', 'dawah_training') then 1 else 2 end; f jsonb; i jsonb; v uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or not public.is_active_member() then raise exception 'Only active members can ask for a reward.' using errcode = '42501'; end if;
  f := public.reward_facts(me.id, v_stage);
  i := public.reward_items(v_stage, f);
  -- In the first six months the 36 hours are asked for Office 365 only.
  if v_stage = 1 and p_reward <> 'office_365' then i := i - 'hours'; end if;
  if not (f ->> 'started')::boolean or exists (select 1 from jsonb_each_text(i) where value <> 'true') then
    raise exception 'Something on the list is still to do.' using errcode = 'P0001';
  end if;
  begin
    insert into public.reward_claims (profile_id, person_name, committee_id, stage, reward, half_year)
    values (me.id, me.full_name, me.committee_id, v_stage, p_reward, public.half_year(current_date)) returning id into v;
  exception when unique_violation then raise exception 'You have already asked for this one.' using errcode = 'P0001';
  end;
  perform public.note_in_audit('reward.claimed', 'reward', v, me.committee_id, me.id, jsonb_build_object('reward', p_reward));
end $$;

create or replace function public.move_reward(p_claim uuid, p_to text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.reward_claims; v_limit int; v_same text[]; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can handle rewards.' using errcode = '42501'; end if;
  select * into c from public.reward_claims where id = p_claim for update;
  if not found then raise exception 'Not found.' using errcode = 'P0001'; end if;
  if c.profile_id = auth.uid() then raise exception 'Another SC Officer has to handle your own reward.' using errcode = 'P0001'; end if;
  if c.status = p_to then return; end if;
  if (c.status, p_to) not in (('claimed', 'confirmed'), ('claimed', 'declined'), ('confirmed', 'declined'), ('confirmed', 'sent'), ('sent', 'given')) then
    raise exception 'That step is not possible now. Reload the page.' using errcode = 'P0001';
  end if;
  if p_to = 'declined' and v_note is null then raise exception 'Say why, so they know.' using errcode = 'P0001'; end if;
  if p_to = 'confirmed' and c.reward in ('semester_25', 'ilm_50', 'darussalam') then
    v_same := case when c.reward = 'darussalam' then array['darussalam'] else array['semester_25', 'ilm_50'] end;
    v_limit := case when c.reward = 'darussalam' then 150 else 50 end;
    -- One at a time, so two officers can't both give the last place.
    perform pg_advisory_xact_lock(hashtext('reward:' || v_same[1] || c.half_year));
    if (select count(*) from public.reward_claims where half_year = c.half_year and reward = any (v_same) and status in ('confirmed', 'sent', 'given')) >= v_limit then
      raise exception 'All % places for this half-year are taken.', v_limit using errcode = 'P0001';
    end if;
  end if;
  update public.reward_claims set status = p_to, note = coalesce(v_note, note), moved_at = now() where id = c.id;
  perform public.note_in_audit('reward.' || p_to, 'reward', c.id, c.committee_id, c.profile_id, jsonb_build_object('reward', c.reward, 'person', c.person_name, 'reason', v_note));
end $$;

-- ── Committees: branches, areas and contacts only officers see ───────────────
alter table public.committees
  add column branch text not null default 'joint' check (branch in ('joint', 'brothers', 'sisters')),
  add column area text check (length(area) <= 80);

create or replace view public.public_committees as
select c.id, c.name, c.slug, c.city, c.country, c.country_code, c.lat, c.lon, c.status, c.founded_on, c.is_placeholder, c.branch, c.area
from public.committees c
where c.is_public = true and c.status in ('active', 'paused');

create table public.committee_contacts (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  full_name text not null check (length(full_name) <= 160),
  title text not null check (length(title) <= 120),
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+$'),
  created_at timestamptz not null default now(),
  unique (committee_id, email)
);
alter table public.committee_contacts enable row level security;
revoke all on public.committee_contacts from public, anon, authenticated;
grant select on public.committee_contacts to authenticated;
create policy "contacts read" on public.committee_contacts for select to authenticated using ((select public.is_sc_officer()));

-- ── Who may call what ────────────────────────────────────────────────────────
revoke all on function public.half_year(date), public.note_in_audit(text, text, uuid, uuid, uuid, jsonb), public.send_request(text, text, text, numeric, text, date), public.withdraw_request(uuid),
  public.answer_request(uuid, text, text), public.plan_rep_meeting(text, timestamptz, text, text), public.move_rep_meeting(uuid, text), public.check_in_rep_meeting(uuid, text),
  public.can_see_rewards(uuid), public.reward_items(integer, jsonb), public.reward_facts(uuid, integer), public.reward_progress(uuid), public.reward_places(),
  public.confirm_reward_item(uuid, integer, text, boolean), public.claim_reward(text), public.move_reward(uuid, text, text) from public, anon, authenticated;
grant execute on function public.send_request(text, text, text, numeric, text, date), public.withdraw_request(uuid), public.answer_request(uuid, text, text),
  public.plan_rep_meeting(text, timestamptz, text, text), public.move_rep_meeting(uuid, text), public.check_in_rep_meeting(uuid, text), public.can_see_rewards(uuid),
  public.reward_progress(uuid), public.reward_places(), public.confirm_reward_item(uuid, integer, text, boolean), public.claim_reward(text), public.move_reward(uuid, text, text) to authenticated;
