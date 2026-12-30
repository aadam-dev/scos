-- Demonstration data: nine committees at different stages of a semester, so
-- every screen has something true to show. People and records are made up.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/demo-seed.sql
--
-- Refuses to run where there is a real person: any profile outside
-- @demo.scos.app stops it. Dates are relative to today, so it never looks old.
-- Safe to run again: it clears only what it made (ids starting d3e0).

begin;

do $$
begin
  if exists (select 1 from public.profiles where email not like '%@demo.scos.app') then
    raise exception 'This database has real people in it. The demo data is for an empty or demo-only database.';
  end if;
end $$;

-- Triggers off while history is written: they would notify people about it.
set local session_replication_role = replica;

-- A stable id per thing: d3e0, then a hash of its name. The 4 and the 8 make it a
-- standard (version 4) id; SCOS turns away any other kind when a form is sent.
create function pg_temp.did(name text) returns uuid language sql immutable as
$$ select ('d3e0' || substr(md5(name), 5, 8) || '4' || substr(md5(name), 14, 3) || '8' || substr(md5(name), 18))::uuid $$;
-- A stable 0..1 "random" number, so every run tells the same story.
create function pg_temp.r(name text) returns float8 language sql immutable as
$$ select ('x' || substr(md5(name || '#'), 1, 7))::bit(28)::int / 268435455.0 $$;

-- Clear the last run.
do $$
declare t text;
begin
  foreach t in array array['awareness_entries','awareness_report_sections','awareness_reports','awareness_cycles','event_rsvps','events','announcements',
    'outreach_follow_ups','outreach_contacts','outreach_visits','planning_items','meeting_resolutions','meeting_minutes','attendance','meeting_participants','meetings','activity_media','hours_log','activity_participants',
    'activities','finance_entries','membership_requests','notifications','officer_requests','rep_meetings','reward_claims','committee_roster','saved_links','officer_messages','funding_lines','funding_requests']
  loop
    execute format('delete from public.%I where id::text like ''d3e0%%''', t);
  end loop;
  delete from public.awareness_report_sections where report_id::text like 'd3e0%';
  delete from public.announcement_recipients where announcement_id::text like 'd3e0%';
  delete from public.service_form_logs; delete from public.service_forms; delete from public.form_details;
  delete from public.service_people; delete from public.hours_left_out; delete from public.hours_told;
  delete from public.activity_participants where activity_id in (select id from public.activities where source_type is not null);
  delete from public.hours_log where source_id in (select id from public.activities where source_type is not null);
  delete from public.activities where source_type is not null;
  delete from public.audit_log where id::text like 'd3e0%';
  delete from public.rep_attendance where meeting_id::text like 'd3e0%';
  delete from public.rep_meeting_codes where meeting_id::text like 'd3e0%';
  delete from public.reward_checks where profile_id::text like 'd3e0%' or profile_id in (select id from public.profiles where email like '%@demo.scos.app');
  -- What the migrations themselves did to the demo committees is not part of the story.
  delete from public.audit_log where entity_type = 'committees' and actor_id is null;
end $$;

-- ── Committees ───────────────────────────────────────────────────────────────
update public.committees set
  semester_start = (date_trunc('month', current_date) - interval '3 months')::date,
  semester_end = (date_trunc('month', current_date) + interval '2 months' - interval '1 day')::date;

create temp table c (slug text, id uuid, city text, people int, energy float8, care float8, last_seen int) on commit drop;
-- energy: how much they do. care: how well they keep records. last_seen: days since anything happened.
insert into c (city, people, energy, care, last_seen) values
  ('Accra', 14, 0.95, 0.93, 1), ('Lagos', 12, 0.9, 0.9, 3), ('Nairobi', 10, 0.85, 0.95, 5), ('Kuala Lumpur', 9, 0.8, 0.88, 4),
  ('London', 8, 0.7, 0.6, 9), ('Dakar', 7, 0.55, 0.85, 12), ('Jakarta', 9, 0.6, 0.55, 20), ('Cairo', 6, 0.45, 0.7, 52), ('Dhaka', 5, 0.35, 0.5, 61);
update c set id = k.id, slug = k.slug from public.committees k where k.city = c.city or k.name ilike c.city || ' %';
delete from c where id is null;
update public.committees k set is_active = true, is_placeholder = false from c where c.id = k.id;

-- ── People ───────────────────────────────────────────────────────────────────
create temp table p (id uuid, email text, name text, committee uuid, city text, role text, pos text, platform text, n int, effort float8) on commit drop;
insert into p
select pg_temp.did('person:' || c.city || i), lower(replace(nm, ' ', '.')) || '.' || lower(replace(c.city, ' ', '')) || i || '@demo.scos.app', nm, c.id, c.city,
  case i when 1 then 'chair' when 2 then 'secretary' else 'member' end,
  case i when 3 then 'treasurer' when 4 then 'events' when 5 then 'outreach' else 'none' end, 'member', i,
  least(1.15, c.energy * (0.45 + 0.8 * pg_temp.r('effort' || c.city || i)))
from c, generate_series(1, 14) i,
  lateral (select (array['Yusuf','Mariam','Ibrahim','Zainab','Abdul','Khadija','Salma','Bilal','Aisha','Hamza','Rukaya','Idris','Safiya','Musa','Halima','Omar','Nana','Farida'])[1 + floor(pg_temp.r('f' || c.city || i) * 18)::int % 18]
    || ' ' || (array['Osei','Bello','Njoroge','Rahman','Owusu','Diop','Hassan','Karim','Addo','Sesay','Ansah','Lawal','Iddrisu','Yeboah','Siddiq','Mohammed'])[1 + floor(pg_temp.r('l' || c.city || i) * 16)::int % 16] as nm) x
where i <= c.people and not (c.city = 'Accra' and i in (1, 3, 6));
-- The four people you can sign in as belong to Accra and keep their own accounts if they have them.
insert into p
select coalesce((select id from public.profiles q where q.email = v.email), pg_temp.did('persona:' || v.email)), v.email, v.name, (select id from c where city = 'Accra'), 'Accra', v.role, v.pos, v.platform, v.n, v.effort
from (values
  ('kwame.boateng@demo.scos.app', 'Kwame Boateng', 'chair', 'none', 'member', 1, 1.05),
  ('fatima.diallo@demo.scos.app', 'Fatima Diallo', 'member', 'treasurer', 'member', 3, 0.9),
  ('amina.mensah@demo.scos.app', 'Amina Mensah', 'member', 'none', 'member', 6, 0.82),
  ('sister.noor@demo.scos.app', 'Sister Noor', 'member', 'none', 'officer', 99, 0)) v(email, name, role, pos, platform, n, effort);

-- No two people share a name: a repeat reads as a mistake.
with again as (
  select id, email, name, row_number() over (order by email) as k from (
    select id, email, name, row_number() over (partition by name order by email) as seen from p) q where seen > 1
), fresh as (
  select id, email, split_part(name, ' ', 1) || ' ' || (array['Quaye','Kamara','Danso','Traore','Sarpong','Conteh','Boadu','Jallow','Mbeki','Abubakar'])[1 + (k - 1) % 10] as name from again
)
update p set name = f.name, email = regexp_replace(p.email, '^[a-z]+\.[a-z]+', lower(replace(f.name, ' ', '.'))) from fresh f where p.id = f.id;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
  confirmation_token, recovery_token, email_change, email_change_token_new)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, '', now(), now(), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', name), '', '', '', '' from p
on conflict (id) do update set email = excluded.email, raw_user_meta_data = excluded.raw_user_meta_data;

insert into public.profiles (id, email, full_name, committee_id, role, position, platform_role, membership_status, joined_date, program_type, target_hours, orientation_completed_at, details_confirmed_at, academy_quiz_passed_at, academy_quiz_score)
select id, email, name, committee, role::public.committee_role, pos::public.committee_position, platform::public.platform_role, 'active',
  current_date - (120 + 40 * (n % 9)), case when n % 5 = 0 then 'Masters' else 'Degree' end, case when n % 5 = 0 then 144 else 216 end, now() - interval '80 days', now() - interval '80 days', case when n % 3 = 0 then null else now() - interval '70 days' end, case when n % 3 = 0 then null else 80 + n % 20 end from p
on conflict (id) do update set full_name = excluded.full_name, email = excluded.email, committee_id = excluded.committee_id, role = excluded.role, position = excluded.position,
  platform_role = excluded.platform_role, program_type = excluded.program_type, target_hours = excluded.target_hours, membership_status = 'active', orientation_completed_at = excluded.orientation_completed_at, details_confirmed_at = excluded.details_confirmed_at,
  academy_quiz_passed_at = excluded.academy_quiz_passed_at, tour_progress = '{}'::jsonb;

-- They have all read what their job asks of them: roleKey() in src/content/duties.ts.
update public.profiles set role_read = case when platform_role = 'officer' then 'officer' else
  concat_ws('+', case when role in ('chair', 'secretary') then role::text end, case when position <> 'none' then position::text end, 'member') end
where id in (select id from p);

update public.committees k set chair_name = p.name from p where p.committee = k.id and p.role = 'chair';
update public.committees k set secretary_name = p.name from p where p.committee = k.id and p.role = 'secretary';

-- ── Service logs ─────────────────────────────────────────────────────────────
create temp table w (id uuid, pid uuid, committee uuid, d date, mins int, k int, care float8, city text) on commit drop;
insert into w
select pg_temp.did('log:' || p.id || i), p.id, p.committee, (current_date - c.last_seen - floor((i - 1) * 9.5 + 7 * pg_temp.r('day' || p.id || i))::int)::date,
  30 * (2 + floor(4 * pg_temp.r('min' || p.id || i))::int), 1 + floor(12 * pg_temp.r('kind' || p.id || i))::int % 12, c.care, p.city
from p join c on c.id = p.committee, generate_series(1, 14) i
where p.platform <> 'officer' and i <= round(10 * p.effort);
delete from w using public.committees k where k.id = w.committee and w.d < k.semester_start - 60;

insert into public.activities (id, committee_id, title, date, category, description, duration_minutes, location, participation_type, created_by, status, lifecycle_status, submitted_to_iou_at, created_at)
select w.id, w.committee, t.title, w.d, t.cat, t.descr, w.mins, case when t.online then 'Online' else w.city end, (case when t.online then 'virtual' else 'on_ground' end)::public.activity_participation_type, w.pid,
  (case when w.d < current_date - 45 then 'approved' else 'pending' end)::public.activity_status,
  (case when w.d < current_date - 45 then 'iou_reviewed' when w.d < current_date - 21 then 'submitted_to_iou' else 'logged' end)::public.log_lifecycle_status,
  case when w.d < current_date - 21 then w.d + 14 end, w.d::timestamptz + interval '18 hours'
from w join (values
  (1, 'Weekend reading club for children', 'Teaching', 'Read with a group of eight to twelve year olds and helped them choose books to take home.', false),
  (2, 'Beach clean-up with the youth group', 'Environment', 'Cleared plastic from the shoreline and sorted it for recycling.', false),
  (3, 'Friday welcome desk at the mosque', 'Community', 'Greeted visitors, handed out programme leaflets and answered questions.', false),
  (4, 'Food parcels for families', 'Relief', 'Packed and delivered parcels to families on the district list.', false),
  (5, 'Online tutoring in mathematics', 'Teaching', 'One-to-one help for two students preparing for exams.', true),
  (6, 'Hospital visit and gift bags', 'Community', 'Visited the children''s ward and gave out gift bags.', false),
  (7, 'Newsletter writing and design', 'Media', 'Wrote two articles and laid out the monthly newsletter.', true),
  (8, 'Blood donation drive', 'Health', 'Registered donors and kept the queue moving.', false),
  (9, 'Quran circle for beginners', 'Teaching', 'Led a weekly circle for adult beginners.', true),
  (10, 'Tree planting at the school', 'Environment', 'Planted and staked seedlings along the school fence.', false),
  (11, 'New student phone calls', 'Outreach', 'Called new students to welcome them and explain the committee.', true),
  (12, 'Careers talk for final-year pupils', 'Outreach', 'Spoke about online study and answered questions.', false)) t(k, title, cat, descr, online) on t.k = w.k;

insert into public.activity_participants (id, activity_id, member_id, submitted_minutes, claimed_minutes, approved_minutes)
select pg_temp.did('part:' || id), id, pid, mins, mins, case when d < current_date - 45 then mins else 0 end from w;
insert into public.hours_log (id, member_id, source_type, source_id, minutes, logged_at, semester_key)
select pg_temp.did('hours:' || w.id), w.pid, 'activity', w.id, w.mins, w.d::timestamptz + interval '18 hours', k.semester_start::text || '_' || k.semester_end::text
from w join public.committees k on k.id = w.committee;
insert into public.activity_media (id, activity_id, storage_path, mime_type, uploaded_by, uploaded_at)
-- The pictures themselves come from scripts/demo-files.mjs, one per kind of service.
select pg_temp.did('media:' || id), id, 'demo/' || (select lower(a.category) from public.activities a where a.id = w.id) || '.jpg', 'image/jpeg', pid, d::timestamptz + interval '19 hours' from w where pg_temp.r('ev' || id) < care;

-- ── Meetings, attendance and minutes ─────────────────────────────────────────
create temp table m (id uuid, committee uuid, city text, at timestamptz, title text, cat text, status text, i int) on commit drop;
insert into m
select pg_temp.did('meet:' || c.city || i), c.id, c.city, (current_date - c.last_seen - 2 - (i - 1) * case when c.energy > 0.8 then 14 else 24 end)::timestamptz + interval '18 hours',
  (array['Executive meeting','General meeting','Outreach planning','Executive meeting','Awareness Month planning','General meeting'])[i], (array['executive','general','working_group','executive','working_group','general'])[i], 'completed', i
from c, generate_series(1, 6) i where i <= ceil(6 * c.energy);
insert into m
select pg_temp.did('next:' || c.city || i), c.id, c.city, (current_date + i * 5 + 1)::timestamptz + interval '18 hours 30 minutes', (array['Executive meeting','General meeting','Finance review'])[i], (array['executive','general','finance'])[i], 'scheduled', 10 + i
from c, generate_series(1, 3) i where c.last_seen < 30 and i <= ceil(3 * c.energy);

insert into public.meetings (id, committee_id, title, description, category, status, scheduled_at, ends_at, timezone, provider, location, join_url, visibility, chair_id, secretary_id, created_by, opened_at, closed_at, attendance_mode, agenda_items)
select m.id, m.committee, m.title, 'Progress since last time, what is coming up and who is doing what.', m.cat, m.status, m.at, m.at + interval '75 minutes', 'Africa/Accra',
  case when m.i % 2 = 0 then 'in_person' else 'link' end, case when m.i % 2 = 0 then m.city || ' community centre' end, case when m.i % 2 = 1 then 'https://meet.example.org/scos-demo' end, 'committee',
  (select id from p where p.committee = m.committee and role = 'chair' limit 1), (select id from p where p.committee = m.committee and role = 'secretary' limit 1), (select id from p where p.committee = m.committee and role = 'chair' limit 1),
  case when m.status = 'completed' then m.at end, case when m.status = 'completed' then m.at + interval '70 minutes' end, 'code', '[]'::jsonb
from m;
-- Regular meeting days: the "General meeting" ahead is each committee's monthly one. A few haven't set a day yet.
delete from public.committee_meeting_plans;
insert into public.committee_meeting_plans (committee_id, every, by_date, month_day, starts_on, start_time, duration_minutes, title, provider, location, chair_id, secretary_id, updated_by, topics)
select x.committee_id, 'monthly', true, extract(day from x.scheduled_at), current_date - 60, '18:30', 75, x.title, 'in_person', coalesce(x.location, 'Community centre'), x.chair_id, x.secretary_id, x.created_by,
  jsonb_build_object(to_char(x.scheduled_at, 'YYYY-MM'), 'Plan the next Awareness Month')
from public.meetings x join m on m.id = x.id where m.status = 'scheduled' and m.i = 12 and x.created_by is not null;
update public.meetings x set plan_date = x.scheduled_at::date from public.committee_meeting_plans p where p.committee_id = x.committee_id and x.title = p.title and x.status = 'scheduled';
insert into public.meeting_participants (id, meeting_id, profile_id, role, rsvp, invited_at, responded_at)
select pg_temp.did('inv:' || m.id || p.id), m.id, p.id, case when p.role in ('chair', 'secretary') then p.role else 'member' end,
  case when m.status = 'completed' or p.role = 'chair' then 'accepted' when p.email like 'amina.%' and m.i = 11 then 'accepted' when p.email like 'amina.%' then 'pending'
    when pg_temp.r('rs' || m.id || p.id) < 0.6 then 'accepted' when pg_temp.r('rs' || m.id || p.id) < 0.72 then 'declined' else 'pending' end, m.at - interval '10 days', m.at - interval '7 days'
from m join p on p.committee = m.committee and p.platform <> 'officer';
insert into public.attendance (id, meeting_id, member_id, status, marked_via, source, marked_at)
select pg_temp.did('att:' || m.id || p.id), m.id, p.id,
  (case when pg_temp.r('at' || m.id || p.id) < 0.42 + 0.5 * p.effort then 'present' when pg_temp.r('at' || m.id || p.id) > 0.94 then 'excused' else 'absent' end)::public.attendance_status, 'code', 'code', m.at + interval '4 minutes'
from m join p on p.committee = m.committee and p.platform <> 'officer' where m.status = 'completed';

-- Minutes someone wrote while trying the demo.
delete from public.meeting_minutes where meeting_id::text like 'd3e0%' and id::text not like 'd3e0%';
insert into public.meeting_minutes (id, meeting_id, summary, decisions, status, created_by, prepared_by, submitted_at, approved_by, approved_at, published_at, version, structured_minutes)
select pg_temp.did('min:' || m.id), m.id, 'The team went through progress since the last meeting, agreed the plan for the coming weeks and shared out the work.', 'Agreed as recorded.',
  case when m.city = 'Accra' and m.i = 2 then 'submitted' else 'published' end,
  s.id, s.id, m.at + interval '1 day', case when m.city = 'Accra' and m.i = 2 then null else ch.id end,
  case when m.city = 'Accra' and m.i = 2 then null else m.at + interval '2 days' end, case when m.city = 'Accra' and m.i = 2 then null else m.at + interval '2 days' end, 1, '{}'::jsonb
from m join p s on s.committee = m.committee and s.role = 'secretary' join p ch on ch.committee = m.committee and ch.role = 'chair' where m.status = 'completed' and not (m.i = 1);
insert into public.meeting_resolutions (id, meeting_id, committee_id, agenda_order, seq, text, minutes_version)
select pg_temp.did('res:' || m.id || n), m.id, m.committee, n, n, (array['Run the reading club every Saturday until the end of term.','Set aside USD 60 for Awareness Month printing.','Ask three schools to host a careers talk in January.','Publish the newsletter on the first Friday of each month.','Pair every new member with a buddy for their first month.'])[1 + (m.i + n) % 5], 1
from m, generate_series(1, 2) n where m.status = 'completed' and m.i between 3 and 5;

-- ── Planning ─────────────────────────────────────────────────────────────────
insert into public.planning_items (id, committee_id, title, category, description, status, owner_id, target_date, location, expected_minutes, created_by)
select pg_temp.did('plan:' || c.city || t.k), c.id, t.title, t.cat, t.descr, t.st::public.planning_status,
  coalesce((select id from p where p.committee = c.id and p.n = t.who limit 1), (select id from p where p.committee = c.id and role = 'chair' limit 1)), current_date + t.due, c.city, t.mins, (select id from p where p.committee = c.id and role = 'chair' limit 1)
from c, (values
  (1, 'Book the hall for the open day', 'Events', 'Confirm the date, the price and the number of chairs.', 'active', 6, 3, 60),
  (2, 'Print the Awareness Month posters', 'Awareness', 'Two sizes, thirty of each. Ask for three quotes.', 'active', 5, -2, 90),
  (3, 'Careers talk at the senior high school', 'Outreach', 'Agree the date with the head and find two speakers.', 'scheduled', 5, 18, 120),
  (4, 'January newsletter', 'Media', 'Four short articles and one page of photos.', 'planned', 6, 12, 180),
  (5, 'Buddy list for new members', 'Members', 'Match every new member with someone who has been here a year.', 'planned', 2, 21, 45),
  (6, 'Community iftar', 'Events', 'Start with the venue and the cooks.', 'idea', 4, 60, 300),
  (7, 'Reading club, autumn term', 'Teaching', 'Every Saturday morning at the library.', 'completed', 6, -20, 600),
  (8, 'Beach clean-up', 'Environment', 'With the youth group.', 'completed', 4, -34, 180)) t(k, title, cat, descr, st, who, due, mins);

-- ── Events ───────────────────────────────────────────────────────────────────
insert into public.events (id, committee_id, title, summary, event_type, status, starts_at, ends_at, timezone, location, join_url, hours_suggest, published, created_by)
select pg_temp.did('event:' || t.k), (select id from c where city = t.city), t.title, t.summary, t.kind::public.event_type, case when t.d < 0 then 'completed' else 'scheduled' end::public.event_status,
  (current_date + t.d)::timestamptz + interval '16 hours', (current_date + t.d)::timestamptz + interval '18 hours', 'Africa/Accra', t.loc, t.url, 2, true, (select id from p where email = 'kwame.boateng@demo.scos.app')
from (values
  (1, 'Accra', 'Open day for new students', 'Meet the committee, see the projects and sign up for one.', 'social', 9, 'Accra community centre', null),
  (2, 'Accra', 'Webinar: studying well while working', 'Three students share how they plan a week.', 'webinar', 4, null, 'https://meet.example.org/scos-demo'),
  (3, 'Accra', 'First-aid training', 'A morning with the Red Cross. Certificates on the day.', 'training', 23, 'Osu library', null),
  (4, 'Lagos', 'Community clean-up morning', 'Gloves and bags provided.', 'outreach', 6, 'Lagos Island', null),
  (5, 'Nairobi', 'Awareness Month showcase', 'What each team did, in five minutes each.', 'social', 14, 'Nairobi', null),
  (6, 'Accra', 'Food parcel packing', 'We packed 140 parcels.', 'outreach', -12, 'Accra', null)) t(k, city, title, summary, kind, d, loc, url)
where exists (select 1 from c where c.city = t.city);
insert into public.event_rsvps (id, event_id, profile_id, status)
select pg_temp.did('rsvp:' || e.id || p.id), e.id, p.id, 'going' from public.events e join p on p.committee = e.committee_id
where e.id::text like 'd3e0%' and p.platform <> 'officer' and pg_temp.r('go' || e.id || p.id) < 0.65;

insert into public.announcements (id, scope, committee_id, title, body, created_by, published_at, ask, urgent, audience, happens_at, link, reply_by)
select pg_temp.did('ann:' || t.k), t.scope, case when t.scope = 'committee' then (select id from c where city = 'Accra') end, t.title, t.body, (select id from p where email = t.by), now() - t.ago * interval '1 day',
  t.ask, t.urgent, t.audience, case when t.d is not null then date_trunc('day', now()) + t.d * interval '1 day' + interval '17 hours' end, t.link, case when t.reply is not null then current_date + t.reply end
from (values
  (1, 'global', 'Awareness Month reports are due soon', 'Please check that every section has evidence before you submit. If you are stuck, reply to your officer early.', 'sister.noor@demo.scos.app', 9, 'none', false, 'everyone', null::int, null, null::int),
  (2, 'committee', 'Open day: volunteers needed', 'We need six people to greet visitors and two to run the sign-up table. Can you come an hour early?', 'kwame.boateng@demo.scos.app', 1, 'coming', false, 'everyone', 9, null, 6),
  (3, 'committee', 'Reading club moves to 10 a.m.', 'From this Saturday we start at ten so the little ones are awake.', 'kwame.boateng@demo.scos.app', 8, 'none', false, 'everyone', null, null, null),
  (4, 'global', 'Webinar: writing a strong Awareness report', 'Forty minutes on what the judges look for, with time for questions. Bring your draft if you have one.', 'sister.noor@demo.scos.app', 3, 'coming', false, 'everyone', 5, 'https://meet.example.org/scos-webinar', 4),
  (5, 'global', 'The evidence rules change on Monday', E'From Monday, every log needs a photo or a file before it goes to IOU.\n\nIf a log has none, write the reason on it. Logs already sent are not affected.', 'sister.noor@demo.scos.app', 1, 'confirm', true, 'everyone', null, null, null),
  (6, 'global', 'How many people came to your last event?', 'One number and one sentence is enough. It goes into the programme report.', 'sister.noor@demo.scos.app', 14, 'answer', false, 'leads', null, null, 2)) t(k, scope, title, body, by, ago, ask, urgent, audience, d, link, reply);

-- Who got each one, and what they did. Livelier committees open and answer more; the four people you can sign in as still owe a reply or two.
insert into public.announcement_recipients (announcement_id, profile_id, committee_id, opened_at, reply, note, replied_at)
select a.id, p.id, p.committee, case when x.opened then a.published_at + (0.05 + pg_temp.r('when' || a.id || p.id)) * least(interval '2 days', now() - a.published_at) end,
  case when x.replied then case a.ask when 'coming' then case when pg_temp.r('say' || a.id || p.id) < 0.62 then 'yes' when pg_temp.r('say' || a.id || p.id) < 0.82 then 'maybe' else 'no' end when 'confirm' then 'read' else 'answered' end end,
  case when x.replied and a.ask = 'answer' then (array['About 40, mostly school leavers.', '65 people. We ran out of chairs.', '28. Rain kept some away.', 'Around 50, and 12 signed up.', '33 people, half of them new.'])[1 + floor(pg_temp.r('note' || a.id || p.id) * 5)::int % 5] end,
  case when x.replied then a.published_at + (0.05 + pg_temp.r('when' || a.id || p.id)) * least(interval '2 days', now() - a.published_at) end
from public.announcements a
join p on p.id is distinct from a.created_by and case when a.scope = 'committee' then p.committee = a.committee_id when a.audience = 'leads' then p.role in ('chair', 'secretary') else true end
join c on c.id = p.committee,
  lateral (select p.email in ('kwame.boateng@demo.scos.app', 'fatima.diallo@demo.scos.app', 'amina.mensah@demo.scos.app') as signs_in) s,
  lateral (select pg_temp.r('open' || a.id || p.id) < 0.25 + 0.7 * c.energy as opened) o,
  lateral (select case when s.signs_in then a.ask = 'none' else o.opened end as opened, not s.signs_in and o.opened and a.ask <> 'none' and pg_temp.r('reply' || a.id || p.id) < 0.75 as replied) x
where a.id::text like 'd3e0%';

-- ── Money ────────────────────────────────────────────────────────────────────
insert into public.finance_entries (id, committee_id, campaign, entry_type, amount, currency, note, receipt_path, created_by, created_at)
select pg_temp.did('fin:' || t.k), (select id from c where city = 'Accra'), t.camp, t.kind, round(t.amt / 10.0, 2), 'USD', t.note, null, (select id from p where email = 'fatima.diallo@demo.scos.app'), now() - t.ago * interval '1 day'
from (values
  (1, 'Members'' contributions', 'in', 1450, 'September collection', true, 92), (2, 'Reading club', 'out', 320, 'Books, 24 copies', true, 84), (3, 'Members'' contributions', 'in', 1280, 'October collection', true, 61),
  (4, 'Beach clean-up', 'out', 210, 'Gloves and bags', true, 55), (5, 'Food parcels', 'in', 3200, 'Donation from the mosque', true, 40), (6, 'Food parcels', 'out', 2740, 'Rice, oil, tins', true, 36),
  (7, 'Members'' contributions', 'in', 1390, 'November collection', true, 30), (8, 'Awareness Month', 'out', 460, 'Poster printing, first batch', false, 11), (9, 'Awareness Month', 'out', 185, 'Transport to schools', false, 6),
  (10, 'Members'' contributions', 'in', 1510, 'December collection', true, 5), (11, 'Open day', 'out', 600, 'Hall deposit', true, 2)) t(k, camp, kind, amt, note, rec, ago);

-- ── Visits and the people met ────────────────────────────────────────────────
insert into public.outreach_visits (id, committee_id, title, kind, place, visited_on, notes, created_by)
select pg_temp.did('visit:' || t.k), (select id from c where city = 'Accra'), t.title, t.kind, t.place, current_date - t.ago, t.notes, (select id from p where email = t.by)
from (values
  (1, 'Careers talk at Accra Girls SHS', 'school', 'Shiashie, Accra', 6, 'About 80 students came. Many asked about studying online while working.', 'amina.mensah@demo.scos.app'),
  (2, 'Friday table at Madina Central Mosque', 'mosque', 'Madina, Accra', 16, 'Good interest from parents. Bring more leaflets next time.', 'kwame.boateng@demo.scos.app'),
  (3, 'Open day at the University of Ghana', 'university', 'Legon, Accra', 31, null, 'amina.mensah@demo.scos.app')) t(k, title, kind, place, ago, notes, by);
insert into public.outreach_contacts (id, committee_id, visit_id, full_name, phone, email, kind, interest, status, assigned_to, next_on, last_contacted_at, agreed, under_18, guardian_agreed, collected_by, created_at)
select pg_temp.did('met:' || t.k), (select id from c where city = 'Accra'), pg_temp.did('visit:' || t.v), t.name, t.phone, t.email, t.kind, t.interest, t.st, w.id, current_date + t.due,
  case when t.st <> 'new' then now() - interval '2 days' end, true, t.minor, t.minor, w.id, (select visited_on from public.outreach_visits where id = pg_temp.did('visit:' || t.v))::timestamptz + interval '16 hours'
from (values
  (1, 1, 'Adwoa Frimpong', '+233 20 555 0101', null, 'student', 'Psychology degree', 'new', 0, true, 'amina.mensah@demo.scos.app'),
  (2, 1, 'Hafsa Alhassan', '+233 20 555 0102', 'hafsa.alhassan@example.org', 'student', 'Quran and Arabic courses', 'contacted', 3, true, 'amina.mensah@demo.scos.app'),
  (3, 1, 'Mr. Daniel Owusu', '+233 20 555 0103', 'd.owusu@example.org', 'teacher', 'A second visit next term', 'interested', -2, false, 'amina.mensah@demo.scos.app'),
  (4, 2, 'Rukaya Sulemana', '+233 20 555 0104', null, 'parent', 'Weekend classes for her children', 'interested', 1, false, 'kwame.boateng@demo.scos.app'),
  (5, 2, 'Ibrahim Tetteh', '+233 20 555 0105', 'ibrahim.tetteh@example.org', 'community', 'Volunteering with the committee', 'joined', null, false, 'kwame.boateng@demo.scos.app'),
  (6, 3, 'Nana Yaa Ofori', null, 'nanayaa.ofori@example.org', 'student', 'Joining the student committee', 'joined', null, false, 'amina.mensah@demo.scos.app'),
  (7, 3, 'Samuel Addo', '+233 20 555 0107', null, 'student', 'Scholarships', 'closed', null, false, 'kwame.boateng@demo.scos.app')) t(k, v, name, phone, email, kind, interest, st, due, minor, by)
join p w on w.email = t.by;
insert into public.outreach_follow_ups (id, contact_id, status, note, next_on, created_by, created_at)
select pg_temp.did('follow:' || t.k), pg_temp.did('met:' || t.m), t.st, t.note, current_date + t.due, k.collected_by, now() - t.ago * interval '1 day'
from (values (1, 2, 'contacted', 'Sent the course list. She will read it with her mother.', 3, 2), (2, 3, 'contacted', 'Thanked him for the visit.', -2, 5), (3, 3, 'interested', 'He will ask the head about a date in February.', -2, 2),
  (4, 4, 'interested', 'Wants the timetable once it is out.', 1, 2), (5, 5, 'joined', 'Filled in the join form.', null, 2), (6, 6, 'joined', 'Came to the last general meeting.', null, 12), (7, 7, 'closed', 'Has found a scholarship elsewhere.', null, 2)) t(k, m, st, note, due, ago)
join public.outreach_contacts k on k.id = pg_temp.did('met:' || t.m);

-- ── Awareness Month ──────────────────────────────────────────────────────────
insert into public.awareness_cycles (id, title, theme, starts_on, ends_on, deadline, opened_by, created_at)
values (pg_temp.did('cycle'), 'Awareness Month ' || extract(year from current_date), 'Caring for our neighbours', current_date - 38, current_date - 8, (current_date + 6)::timestamptz + interval '23 hours', (select id from p where platform = 'officer'), now());
insert into public.awareness_reports (id, cycle_id, committee_id, status, internal_status, submitted_at, reviewed_at, reviewed_by, officer_notes, lessons, deadline_override, prepared_by, reach)
select pg_temp.did('aw:' || c.city), pg_temp.did('cycle'), c.id, t.st::public.awareness_report_status, case when t.st in ('submitted', 'accepted') then 'ready' else 'compiling' end,
  case when t.st <> 'draft' then now() - t.ago * interval '1 day' end, case when t.st in ('accepted', 'returned') then now() - (t.ago - 1) * interval '1 day' end, case when t.st in ('accepted', 'returned') then (select id from p where platform = 'officer') end,
  t.note, 'Starting earlier with the schools made the biggest difference.', case when t.late then (current_date - 3)::timestamptz end, (select id from p where p.committee = c.id and role = 'secretary' limit 1), jsonb_build_object('people', t.reach)
from c join (values ('Accra', 'draft', 0, null, false, 640), ('Lagos', 'submitted', 2, null, false, 910), ('Nairobi', 'accepted', 6, 'Clear and well evidenced. Thank you.', false, 780), ('Kuala Lumpur', 'accepted', 5, 'A strong set of photographs.', false, 520),
  ('London', 'returned', 4, 'Please add photos for the two school visits, and say how you counted the people reached.', false, 300), ('Dakar', 'submitted', 1, null, false, 410), ('Jakarta', 'draft', 0, null, false, 0), ('Cairo', 'draft', 0, null, true, 0)) t(city, st, ago, note, late, reach) on t.city = c.city;

insert into public.awareness_entries (id, cycle_id, committee_id, kind, title, reach_estimate, status, author_id)
select pg_temp.did('entry:' || c.city || t.k), pg_temp.did('cycle'), c.id, t.kind, t.title, t.reach, 'ready', (select id from p where p.committee = c.id and p.n = t.k limit 1)
from c, (values (2, 'team_activity', 'School visit: caring for our neighbours', 180), (4, 'team_activity', 'Street stall outside the market', 240), (5, 'individual_outreach', 'Talk with my study group', 14), (1, 'promo_post', 'Poster shared on our page', 206)) t(k, kind, title, reach)
where exists (select 1 from public.awareness_reports r where r.id = pg_temp.did('aw:' || c.city)) and exists (select 1 from p where p.committee = c.id and p.n = t.k);

-- An earlier Awareness Month, every report accepted and scored: the ranking is waiting for the all-rep meeting.
insert into public.awareness_cycles (id, title, theme, starts_on, ends_on, deadline, opened_by, created_at)
values (pg_temp.did('cycle0'), 'Awareness Month, spring', 'Learning at any age', current_date - 230, current_date - 200, (current_date - 190)::timestamptz, (select id from p where platform = 'officer'), now() - interval '244 days');
insert into public.awareness_reports (id, cycle_id, committee_id, status, internal_status, submitted_at, reviewed_at, reviewed_by, lessons, prepared_by)
select pg_temp.did('aw0:' || c.city), pg_temp.did('cycle0'), c.id, 'accepted', 'ready', now() - interval '195 days', now() - interval '188 days', (select id from p where platform = 'officer'), 'Booking the hall early helped.', (select id from p where p.committee = c.id and role = 'secretary' limit 1) from c;
insert into public.awareness_entries (id, cycle_id, committee_id, kind, title, happened_on, place, description, reach_estimate, status, author_id)
select pg_temp.did('entry0:' || c.city || t.k), pg_temp.did('cycle0'), c.id, t.kind, t.title, current_date - t.ago, t.place, t.words, (t.reach * (0.6 + pg_temp.r('reach0' || c.city || t.k)))::int, 'included', (select id from p where p.committee = c.id and p.n = t.k limit 1)
from c, (values
  (2, 'team_activity', 'Open evening for adult learners', 224, 'Community library', 'Two short talks, then questions. Most who came had left school early and wanted to know if they could still study.', 90),
  (4, 'team_activity', 'Stall at the weekend market', 215, 'Weekend market', 'We answered questions about free courses and handed out the course list.', 160),
  (1, 'promo_post', 'Three short videos from students who work', 210, null, 'Shared on our page and in the neighbourhood groups.', 240),
  (3, 'individual_outreach', 'Helped my neighbour sign up for a free course', 206, null, 'She finished the first lesson the same evening.', 1)) t(k, kind, title, ago, place, words, reach)
where exists (select 1 from p where p.committee = c.id and p.n = t.k);
insert into public.awareness_judging (id, cycle_id, status, winners, closes_at, opened_at, closed_at, created_by, created_at, criteria)
select pg_temp.did('judging0'), pg_temp.did('cycle0'), 'review', 5, now() - interval '1 day', now() - interval '15 days', now() - interval '20 hours', (select id from p where platform = 'officer'), now() - interval '16 days', jsonb_agg(jsonb_build_object('key', k, 'title', t, 'about', a, 'weight', w, 'levels', to_jsonb(l)) order by n)
from (values
  (1, 'activities', 'Activities', 'How varied and well planned the activities were, and how well they fit the theme.', 2, array['No activity is described.', 'One small activity, with little planning or link to the theme.', 'A few activities, but alike or loosely linked to the theme.', 'Several activities that fit the theme and were planned.', 'Varied, well planned activities that clearly serve the theme.', 'Varied and original activities, very well planned and true to the theme throughout.']),
  (2, 'reach', 'Reach and impact', 'How many people were reached for a committee of this size, and what changed for them.', 1, array['Nothing shows who was reached.', 'Very few people reached, with no sign of a difference.', 'Some people reached, but the difference made is unclear.', 'Fair reach for the committee''s size, with some difference shown.', 'Good reach for its size, with a clear difference shown.', 'Strong reach for its size, with a clear and lasting difference for people.']),
  (3, 'teamwork', 'Teamwork', 'How many members took part, and how the work was shared.', 1, array['Nothing shows who took part.', 'One or two people did everything.', 'A small group did most of the work.', 'About half the members took part.', 'Most members took part, with the work shared.', 'Nearly everyone took part, and the work was shared well.']),
  (4, 'evidence', 'Evidence', 'How well photos, dates and figures back up what the report says.', 1, array['No evidence.', 'Very little evidence, or it doesn''t match the report.', 'Some activities have evidence, but with gaps.', 'Most activities have evidence.', 'Nearly every activity has clear evidence with captions.', 'Every activity is backed by clear photos or records, with captions.']),
  (5, 'report', 'Report and lessons', 'How clear and honest the report is, and how useful its lessons are to others.', 1, array['The written parts are missing.', 'Hard to follow, with no lessons.', 'Readable, but thin or missing lessons.', 'Clear, with some lessons.', 'Clear and honest, with useful lessons.', 'Very clear and honest, with lessons other committees can use.'])) q(n, k, t, a, w, l);
insert into public.awareness_judges (id, judging_id, name, profile_id, committee_id, link_hash, last_seen_at, created_at)
select pg_temp.did('judge:' || k), pg_temp.did('judging0'), n, o, (select id from c where city = skips), case when o is null then encode(extensions.gen_random_bytes(32), 'hex') end, now() - k * interval '1 day', now() - interval '16 days'
from (values (1, 'Halima Yusuf', null::uuid, null), (2, 'Idris Cole', null, 'Lagos'), (3, 'Maryam Khan', null, null), (4, 'Sister Noor', (select id from p where platform = 'officer'), 'Accra')) j(k, n, o, skips);
insert into public.awareness_scores (judging_id, judge_id, report_id, scores, complete, comment)
select pg_temp.did('judging0'), pg_temp.did('judge:' || j), pg_temp.did('aw0:' || t.city),
  case when t.city = 'Cairo' and j = 3 then '{"activities":5,"reach":5,"teamwork":4,"evidence":5,"report":5}'::jsonb
    else (select jsonb_object_agg(k, greatest(0, least(5, v + case when (j + n) % 4 = 0 then 1 when (j + 2 * n) % 5 = 0 then -1 else 0 end))) from (values (1, 'activities', a), (2, 'reach', b), (3, 'teamwork', d), (4, 'evidence', e), (5, 'report', f)) q(n, k, v)) end,
  true, case when j = 1 and t.city = 'Accra' then 'The open evening was the strongest part. Next time, say how many people went on to sign up.' when j = 3 and t.city = 'Accra' then 'Clear photos, and every one had a caption.' when j = 2 and t.city = 'London' then 'You can see that everyone took a share of the work.' end
from (values ('Nairobi', 5, 4, 5, 4, 5), ('Lagos', 4, 5, 4, 4, 4), ('Accra', 4, 4, 4, 5, 4), ('Kuala Lumpur', 4, 4, 3, 4, 4), ('Dakar', 3, 4, 4, 4, 3), ('Jakarta', 3, 4, 4, 4, 3), ('London', 3, 3, 5, 3, 3), ('Cairo', 2, 3, 3, 2, 3), ('Dhaka', 2, 2, 2, 3, 2)) t(city, a, b, d, e, f), generate_series(1, 4) j
where not (j = 2 and t.city = 'Lagos') and not (j = 4 and t.city = 'Accra');

-- The written part of each report. Without these rows the report page has nothing to open.
insert into public.awareness_report_sections (id, report_id, key, title, position, source, required, hint, body, complete)
select pg_temp.did('sec:' || r.id || s.key), r.id, s.key, s.title, s.pos, s.source, s.required, s.hint,
  case when s.words is null or (r.status = 'draft' and s.key <> 'committee') then '{}'::jsonb
    else jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', replace(s.words, '{city}', c.city)))))) end,
  s.words is not null and r.status <> 'draft'
from public.awareness_reports r join c on c.id = r.committee_id, (values
  (0, 'summary', 'Executive summary', 'narrative', true, 'Three or four sentences: what the committee did this Awareness Month, who it reached and what changed.', 'This Awareness Month the {city} committee visited a school, ran a street stall and spoke with study groups about caring for our neighbours. Most people we met had not heard of the university before. Two schools have asked us to come back next term.'),
  (1, 'committee', 'Committee and team', 'narrative', false, 'Who led the campaign, how the work was shared, and any partners.', 'The secretary kept the plan and the chair spoke with the schools. Members signed up for one activity each, so nobody carried the whole campaign.'),
  (2, 'figures', 'Key figures', 'figures', false, 'These numbers are counted from the evidence members added. Add a sentence of context if it helps.', null),
  (3, 'team', 'Team activities', 'team', true, 'Each team activity appears here with its photos and captions. Add a short introduction.', 'We chose two activities the whole team could join, one indoors and one on the street.'),
  (4, 'individual', 'Individual outreach', 'individual', false, 'What members did on their own, grouped by member.', null),
  (5, 'promo', 'Promotion and media', 'promo', false, 'Posts, flyers, broadcasts and their reach.', null),
  (6, 'funds', 'Funds', 'funds', false, 'Money raised and spent for the campaign, with a short note on how it was used.', null),
  (7, 'lessons', 'Challenges and lessons', 'narrative', true, 'What was hard, what you would do differently, and what worked well.', 'Permission from the schools took longer than we planned. Starting earlier made the biggest difference, and next year we will write to them a month ahead.'),
  (8, 'recommendations', 'Recommendations', 'narrative', false, 'What the SC officers or next year''s committee should do.', 'A shared letter to schools from the university would save every committee a week.'),
  (9, 'credits', 'Contributors', 'credits', false, 'Everyone who added evidence or was tagged in it.', null)) s(pos, key, title, source, required, hint, words)
where r.id::text like 'd3e0%';

-- ── Requests to the officers, All Rep meetings and member rewards ────────────
insert into public.officer_requests (id, committee_id, author_id, author_name, kind, title, details, amount, currency, needed_by, status, reply, decided_by, decided_at, created_at)
select pg_temp.did('ask:' || t.k), p.committee, p.id, p.name, t.kind, t.title, t.details, t.amount, t.cur, current_date + t.due, t.status, t.reply,
  case when t.reply is not null then (select id from p where platform = 'officer') end, case when t.reply is not null then now() - t.ago * interval '1 day' + interval '26 hours' end, now() - t.ago * interval '1 day'
from (values
  (1, 'Accra', 'chair', 'speaker', 'Speaker for our study evening', 'A lecturer from the nursing school would speak for 30 minutes about studying while working shifts. The talk is online and open to everyone.', null::numeric, null, 18, 'approved', 'Approved. Please send us the recording afterwards.', 9),
  (3, 'Lagos', 'chair', 'idea', 'A shared list of radio stations', 'Three committees near us have been on local radio. A shared list of contacts would save everyone the first week of calls.', null, null, null, 'open', null, 1),
  (4, 'Nairobi', 'secretary', 'issue', 'Two students can''t open their course', 'They paid on time and still see the payment page. Both have written to support and had no answer for a week.', null, null, null, 'open', null, 3)
) t(k, city, role, kind, title, details, amount, cur, due, status, reply, ago) join p on p.city = t.city and p.role = t.role and p.platform <> 'officer';
update public.officer_requests set urgent = true where id = pg_temp.did('ask:4');
insert into public.officer_requests (id, committee_id, author_id, author_name, kind, title, details, status, owner_id, first_reply_at, created_at)
select pg_temp.did('ask:5'), a.committee, a.id, a.name, 'issue', 'A certificate with the old name on it', 'One of our members changed their name last year. The certificate they downloaded this week still shows the old one, and they need it for a job application.', 'waiting', o.id, now() - interval '3 days', now() - interval '4 days'
from p a, p o where a.email = 'amina.mensah@demo.scos.app' and o.platform = 'officer';
insert into public.officer_messages (id, request_id, author_id, author_name, from_officer, body, created_at)
select pg_temp.did('msg:1'), pg_temp.did('ask:5'), o.id, o.name, true, 'Thank you for sending this. Has the member changed the name on their student profile, or only told the committee?', now() - interval '3 days' from p o where o.platform = 'officer';

-- ── Funding: one request at each stage ───────────────────────────────────────
delete from public.funding_pots where updated_by in (select id from p);
delete from public.committee_rates where committee_id = (select id from c where city = 'Accra');
insert into public.committee_rates select (select id from c where city = 'Accra'), 'GHS', 12.5, current_date - 9, (select id from p where email = 'fatima.diallo@demo.scos.app');
insert into public.funding_pots (half_year, amount, updated_by) select distinct public.half_year(current_date + d), 2500, (select id from p where platform = 'officer') from (values (0), (12), (24)) v(d) on conflict (half_year) do nothing;
insert into public.funding_requests (id, committee_id, author_id, author_name, title, programme_on, half_year, place, audience, goal, price_currency, rate, rate_on, own_share, asked, approved, status, sent_by, sent_at, needed_by, received_on, received_amount, report, report_people, reported_by, reported_at, closed_at, decided_by, decided_at, created_at)
select pg_temp.did('fund:' || t.k), w.committee, w.id, w.name, t.title, current_date + t.day, public.half_year(current_date + t.day), t.place, t.audience, t.goal, t.cur, t.rate, current_date - t.ago, t.own, t.asked, t.approved, t.status,
  s.id, now() - t.ago * interval '1 day', case when t.k = 1 then current_date + 5 end,
  case when t.status in ('received', 'closed') then current_date - t.ago + 6 end, case when t.status in ('received', 'closed') then t.approved end,
  t.report, t.people, case when t.report is not null then s.id end, case when t.report is not null then now() - interval '9 days' end, case when t.status = 'closed' then now() - interval '7 days' end,
  case when t.status in ('received', 'closed', 'declined') then (select id from p where platform = 'officer') end, case when t.status in ('received', 'closed', 'declined') then now() - (t.ago - 2) * interval '1 day' end, now() - (t.ago + 1) * interval '1 day'
from (values
  (1, 'Accra', 'fatima.diallo@demo.scos.app', 'Open day at the community hall', 12, 'Community hall, Madina', 'About 80 school leavers and their parents', 'Show what studying with IOU is like, help people apply on the day, and follow up with everyone who leaves a number.', 'GHS', 12.5, 40, 200, null::numeric, 'sent', null, null::int, 2),
  (2, 'Accra', 'fatima.diallo@demo.scos.app', 'Study evenings before exams', -4, 'Library, Legon', '30 IOU students in Accra', 'Three quiet evenings with a tutor, so nobody studies for the exams alone.', 'GHS', 12.5, 0, 96, 84, 'received', null, null, 24),
  (3, 'Lagos', null, 'A month on local radio', 24, 'Three stations in Lagos', 'Listeners who have not heard of IOU', 'Four short programmes, each with a student who can say how they study while working.', 'USD', 1, 100, 520, null, 'question', null, null, 5),
  (4, 'Nairobi', null, 'Booth at the education fair', -23, 'Exhibition centre, Nairobi', 'Visitors to the fair, over two days', 'Speak to 200 people and collect the details of those who want to hear from us.', 'USD', 1, 0, 240, 240, 'received', null, null, 44),
  (5, 'Lagos', null, 'Flyers for ten schools', -30, 'Ten schools in Ikeja', 'Final-year pupils', 'Leave flyers and a short talk in each school.', 'USD', 1, 0, 130, 130, 'closed', 'We reached all ten schools. Two asked us back for a parents'' evening.', 640, 50)
) t(k, city, writer, title, day, place, audience, goal, cur, rate, own, asked, approved, status, report, people, ago)
join p s on s.city = t.city and s.role = 'chair' and s.platform <> 'officer' join p w on w.id = coalesce((select id from p where email = t.writer), s.id);
insert into public.funding_lines (id, request_id, sort, item, quantity, unit_cost, usd, approved)
select pg_temp.did('line:' || k || '.' || n), pg_temp.did('fund:' || k), n, item, q, cost, round(q * cost / (select rate from public.funding_requests where id = pg_temp.did('fund:' || k)), 2), approved
from (values (1, 1, 'Hall hire, one day', 1, 1250, null::numeric), (1, 2, 'Flyers', 400, 2.5, null), (1, 3, 'Banners', 2, 375, null),
  (2, 1, 'Tutor, three evenings', 3, 250, 60), (2, 2, 'Snacks and water', 3, 150, 24),
  (3, 1, 'Air time, four programmes', 4, 130, null), (3, 2, 'Recording', 1, 100, null), (4, 1, 'Booth, two days', 1, 180, 180), (4, 2, 'Printing', 300, 0.2, 60), (5, 1, 'Flyers', 1000, 0.13, 130)) v(k, n, item, q, cost, approved);
insert into public.officer_messages (id, funding_id, author_id, author_name, from_officer, body, created_at)
select pg_temp.did('fmsg:' || k), pg_temp.did('fund:' || f), o.id, o.name, true, body, now() - ago * interval '1 day'
from (values (1, 2, 'Approved. We lowered the snacks, as the library sells water at cost.', 22), (2, 3, 'Which stations are these, and have they agreed a price? Please attach the quote.', 3)) v(k, f, body, ago), p o where o.platform = 'officer';
insert into public.finance_entries (id, committee_id, campaign, entry_type, amount, currency, note, created_by, created_at, funding_id, funding_line_id, local_currency, local_amount, rate)
select pg_temp.did('ffin:' || k), (select id from c where city = 'Accra'), 'Study evenings before exams', kind, amt, 'USD', note, (select id from p where email = 'fatima.diallo@demo.scos.app'), now() - ago * interval '1 day', pg_temp.did('fund:2'), case when line > 0 then pg_temp.did('line:2.' || line) end, case when line > 0 then 'GHS' end, loc, case when line > 0 then 12.5 end
from (values (1, 'in', 84, 'Funding from IOU', 18, 0, null::numeric), (2, 'out', 60, 'Tutor, three evenings', 4, 1, 750)) v(k, kind, amt, note, ago, line, loc);

insert into public.finance_entries (id, committee_id, campaign, entry_type, amount, currency, note, created_by, created_at, funding_id, funding_line_id)
select pg_temp.did('ffin2:' || k), f.committee_id, f.title, kind, amt, 'USD', v.note, f.author_id, now() - ago * interval '1 day', f.id, case when line is not null then pg_temp.did('line:' || line) end
from (values (1, 4, 'in', 240, 'Funding from IOU', 38, null), (2, 4, 'out', 180, 'Booth, two days', 23, '4.1'), (3, 5, 'in', 130, 'Funding from IOU', 44, null), (4, 5, 'out', 130, 'Flyers', 31, '5.1')) v(k, req, kind, amt, note, ago, line)
join public.funding_requests f on f.id = pg_temp.did('fund:' || req);

insert into public.rep_meetings (id, title, starts_at, link, agenda, created_by, opened_at, closed_at, created_at)
select pg_temp.did('rep:' || k), title, at, 'https://meet.example.com/all-rep', agenda, (select id from p where platform = 'officer'), case when k = 1 then at end, case when k = 1 then at + interval '80 minutes' end, at - interval '16 days'
from (values (1, 'First All Rep meeting', (current_date - 40)::timestamptz + interval '15 hours', 'The semester plan, and what each committee needs.'),
  (2, 'Second All Rep meeting', (current_date + 13)::timestamptz + interval '15 hours', 'Awareness Month results, prizes and plans for next semester.')) v(k, title, at, agenda);
insert into public.rep_meeting_codes (meeting_id, code) select pg_temp.did('rep:' || k), c from (values (1, 'KDM4WP7R'), (2, 'RTH7NB3X')) v(k, c);
insert into public.rep_attendance (meeting_id, profile_id, committee_id, marked_at)
select pg_temp.did('rep:1'), id, committee, (current_date - 40)::timestamptz + interval '15 hours' + n * interval '1 minute' from p
where platform <> 'officer' and (email = 'amina.mensah@demo.scos.app' or role in ('chair', 'secretary') or pg_temp.r('rep' || id) < effort * 0.6);

insert into public.reward_checks (profile_id, stage, item, confirmed_by, confirmed_at)
select p.id, s, i, (select id from p ch where ch.committee = p.committee and ch.role = 'chair'), now() - interval '6 days'
from p, (values (1, 'awareness'), (1, 'role'), (2, 'awareness')) v(s, i) where p.city = 'Accra' and p.platform <> 'officer' and p.role = 'member' and (p.email = 'amina.mensah@demo.scos.app' or p.n % 3 = 0);
insert into public.reward_claims (id, profile_id, person_name, committee_id, stage, reward, half_year, status, claimed_at, moved_at)
select pg_temp.did('claim:' || t.k), p.id, p.name, p.committee, t.stage, t.reward, public.half_year(current_date), t.status, now() - t.ago * interval '1 day', case when t.status <> 'claimed' then now() - (t.ago - 1) * interval '1 day' end
from (values (1, 'Lagos', 2, 2, 'semester_25', 'claimed', 1), (2, 'Nairobi', 4, 1, 'id_card', 'claimed', 2), (3, 'Nairobi', 2, 2, 'ilm_50', 'confirmed', 6), (4, 'Kuala Lumpur', 2, 2, 'darussalam', 'sent', 12), (5, 'Lagos', 4, 1, 'office_365', 'given', 20)
) t(k, city, n, stage, reward, status, ago) join p on p.city = t.city and p.n = t.n;

-- ── People asking to join, and what the inbox holds ──────────────────────────
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change, email_change_token_new)
select pg_temp.did('join' || k), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', e, '', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', '', '', '', ''
from (values (1, 'abena.sarpong@demo.scos.app'), (2, 'tariq.issah@demo.scos.app')) v(k, e) on conflict (id) do nothing;
insert into public.profiles (id, email, full_name, role, membership_status)
select pg_temp.did('join' || k), e, n, 'member', 'pending_review' from (values (1, 'abena.sarpong@demo.scos.app', 'Abena Sarpong'), (2, 'tariq.issah@demo.scos.app', 'Tariq Issah')) v(k, e, n) on conflict (id) do nothing;
insert into public.membership_requests (id, committee_id, user_id, status, message, created_at)
select pg_temp.did('req' || k), (select id from c where city = 'Accra'), pg_temp.did('join' || k), 'pending', msg, now() - k * interval '1 day'
from (values (1, 'I am in my second year of Psychology and would like to help with the reading club.'), (2, 'I moved to Accra last month. I ran outreach at my last school and would love to join in.')) v(k, msg);

insert into public.notifications (id, recipient_id, type, title, body, href, category, priority, created_at, read_at)
select pg_temp.did('note:' || k), (select id from p where email = who), t, title, body, href, cat, 'normal', now() - ago * interval '1 hour', case when ago > 40 then now() - interval '20 hours' end
from (values
  (1, 'amina.mensah@demo.scos.app', 'meeting.invited', 'You are invited: General meeting', 'Tell the organisers whether you can come.', '/meetings', 'meetings', 3),
  (2, 'amina.mensah@demo.scos.app', 'announcement.published', 'Open day: volunteers needed', 'Can you come? Say yes, maybe or no.', '/announcements/' || pg_temp.did('ann:2'), 'announcements', 26),
  (3, 'amina.mensah@demo.scos.app', 'minutes.published', 'Minutes are out: Executive meeting', 'Read what was decided.', '/meetings/archive', 'meetings', 50),
  (4, 'kwame.boateng@demo.scos.app', 'membership.requested', 'Abena Sarpong wants to join', 'Read their note and give them an answer.', '/admin/intake', 'membership', 5),
  (5, 'kwame.boateng@demo.scos.app', 'minutes.submitted', 'Minutes waiting for your sign-off', 'General meeting', '/admin/meetings', 'meetings', 20),
  (6, 'sister.noor@demo.scos.app', 'awareness.submitted', 'Dakar submitted its Awareness report', 'Ready for your decision.', '/officer/awareness', 'awareness', 22),
  (7, 'sister.noor@demo.scos.app', 'awareness.submitted', 'Lagos submitted its Awareness report', 'Ready for your decision.', '/officer/awareness', 'awareness', 47),
  (8, 'fatima.diallo@demo.scos.app', 'finance.posted', 'Hall deposit posted', 'Open day, USD 60.00', '/finance', 'finance', 30)) v(k, who, t, title, body, href, cat, ago);

-- ── Hours added from the register ────────────────────────────────────────────
-- The latest Accra meeting only, so the logbook shows both kinds of entry.
select public.fill_hours('meeting', m.id, t.member_id) from m join public.attendance t on t.meeting_id = m.id where m.city = 'Accra' and m.i = 1 and t.status = 'present';
insert into public.hours_told (activity_id) select id from public.activities where source_type is not null on conflict do nothing;

-- ── Supervisor forms ─────────────────────────────────────────────────────────
-- Logs already sent to IOU, grouped per person. Signatures come from scripts/demo-files.mjs.
create temp table f on commit drop as
select pg_temp.did('form:' || x.pid) id, x.*, row_number() over (partition by x.committee order by x.email <> 'amina.mensah@demo.scos.app', x.name) n
from (select w.pid, w.committee, p.email, p.name, w.city, array_agg(w.id order by w.d) logs, sum(w.mins) mins, min(w.d) a, max(w.d) b
  from w join p on p.id = w.pid where w.city in ('Accra', 'Lagos') and p.role = 'member' and w.d < current_date - 21 and w.d >= current_date - 45
    and exists (select 1 from public.activity_media e where e.activity_id = w.id) group by 1, 2, 3, 4, 5) x;
delete from f where n > case when city = 'Accra' then 3 else 2 end or email like 'fatima.%';
insert into public.service_forms (id, kind, status, member_id, committee_id, student_name, student_number, work_type, organisation, country, city, starts_on, ends_on, minutes, job_description, activities, sent_at, created_at)
select f.id, 'committee', 'sent', f.pid, f.committee, f.name, 'DEMO' || lpad((abs(hashtext(f.name)) % 100000)::text, 5, '0'), 'both', 'IOU Student Committee: ' || regexp_replace(k.name, ' Student Committee$', ''), coalesce(k.country, 'Ghana'), f.city, f.a, f.b, f.mins,
  'Volunteer with ' || k.name || '. Helped at community service, teaching and outreach activities.',
  (select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'date', a.date, 'minutes', a.duration_minutes, 'kind', a.category, 'register', false) order by a.date) from public.activities a where a.id = any (f.logs)),
  now() - make_interval(hours => 20 * f.n::int), now() - make_interval(hours => 20 * f.n::int)
from f join public.committees k on k.id = f.committee;
insert into public.service_form_logs (form_id, activity_id) select f.id, l from f, unnest(f.logs) l;
insert into public.form_details (profile_id, student_number, country, city) select member_id, student_number, country, city from public.service_forms;

-- ── The audit trail these records would have left ────────────────────────────
-- The seed writes with triggers off, so it says here what people did and when.
create function pg_temp.audit(key text, at timestamptz, actor uuid, committee uuid, act text, typ text, ent uuid, subject uuid, meta jsonb, ptype text default null, parent uuid default null) returns void language sql as
$$ insert into public.audit_log (id, created_at, actor_id, committee_id, action, entity_type, entity_id, subject_id, source, meta, parent_type, parent_id)
   values (pg_temp.did('audit:' || key), at, actor, committee, act, typ, ent, subject, 'db', meta, ptype, parent) on conflict (id) do nothing $$;
create function pg_temp.ch(k text, a jsonb, b jsonb) returns jsonb language sql immutable as $$ select jsonb_build_object(k, jsonb_build_object('from', a, 'to', b)) $$;

do $$ begin
  perform pg_temp.audit('log:' || a.id, a.created_at, a.created_by, a.committee_id, 'create', 'activities', a.id, a.created_by, jsonb_build_object('title', a.title)) from public.activities a where a.id::text like 'd3e0%';
  perform pg_temp.audit('media:' || x.id, x.uploaded_at, x.uploaded_by, a.committee_id, 'create', 'activity_media', x.id, x.uploaded_by, jsonb_build_object('title', a.title), 'activity', a.id)
    from public.activity_media x join public.activities a on a.id = x.activity_id where x.id::text like 'd3e0%';
  perform pg_temp.audit('sent:' || a.id, a.submitted_to_iou_at + interval '10 hours', ch.id, a.committee_id, 'update', 'activities', a.id, a.created_by, jsonb_build_object('title', a.title, 'changes', pg_temp.ch('lifecycle_status', '"logged"', '"submitted_to_iou"')))
    from public.activities a join p ch on ch.committee = a.committee_id and ch.role = 'chair' where a.id::text like 'd3e0%' and a.submitted_to_iou_at is not null;
  perform pg_temp.audit('reviewed:' || a.id, a.submitted_to_iou_at + interval '12 days 11 hours', ch.id, a.committee_id, 'update', 'activities', a.id, a.created_by, jsonb_build_object('title', a.title, 'changes', pg_temp.ch('lifecycle_status', '"submitted_to_iou"', '"iou_reviewed"')))
    from public.activities a join p ch on ch.committee = a.committee_id and ch.role = (case when exists (select 1 from p mine where mine.id = a.created_by and mine.role = 'chair') then 'secretary' else 'chair' end) where a.id::text like 'd3e0%' and a.lifecycle_status = 'iou_reviewed'; -- nobody reviews their own
  -- A few people corrected their hours the day after.
  perform pg_temp.audit('hours:' || a.id, a.created_at + interval '20 hours', a.created_by, a.committee_id, 'update', 'activities', a.id, a.created_by, jsonb_build_object('title', a.title, 'changes', pg_temp.ch('duration_minutes', to_jsonb(a.duration_minutes + 30), to_jsonb(a.duration_minutes))))
    from public.activities a where a.id::text like 'd3e0%' and pg_temp.r('fix' || a.id) < 0.12;
  perform pg_temp.audit('meet:' || x.id, least(x.scheduled_at - interval '10 days', now() - interval '3 hours' - make_interval(mins => abs(hashtext(x.id::text)) % 2880)), x.created_by, x.committee_id, 'create', 'meetings', x.id, x.created_by, jsonb_build_object('title', x.title)) from public.meetings x where x.id::text like 'd3e0%';
  perform pg_temp.audit('invite:' || i.id, least(x.scheduled_at - interval '10 days', now() - interval '3 hours' - make_interval(mins => abs(hashtext(x.id::text)) % 2880)), x.created_by, x.committee_id, 'create', 'meeting_participants', i.id, i.profile_id, jsonb_build_object('title', x.title), 'meeting', x.id)
    from public.meeting_participants i join public.meetings x on x.id = i.meeting_id where i.id::text like 'd3e0%';
  perform pg_temp.audit('open:' || x.id, x.opened_at, x.created_by, x.committee_id, 'status:open', 'meetings', x.id, x.created_by, jsonb_build_object('title', x.title, 'changes', pg_temp.ch('status', '"scheduled"', '"open"'))) from public.meetings x where x.id::text like 'd3e0%' and x.opened_at is not null;
  perform pg_temp.audit('close:' || x.id, x.closed_at, x.created_by, x.committee_id, 'status:completed', 'meetings', x.id, x.created_by, jsonb_build_object('title', x.title, 'changes', pg_temp.ch('status', '"open"', '"completed"'))) from public.meetings x where x.id::text like 'd3e0%' and x.closed_at is not null;
  perform pg_temp.audit('minsent:' || n.id, n.submitted_at, n.prepared_by, x.committee_id, 'status:submitted', 'meeting_minutes', n.id, n.created_by, jsonb_build_object('title', x.title, 'changes', pg_temp.ch('status', '"draft"', '"submitted"')), 'meeting', x.id)
    from public.meeting_minutes n join public.meetings x on x.id = n.meeting_id where n.id::text like 'd3e0%' and n.submitted_at is not null;
  perform pg_temp.audit('minout:' || n.id, n.approved_at, n.approved_by, x.committee_id, 'status:published', 'meeting_minutes', n.id, n.created_by, jsonb_build_object('title', x.title, 'changes', pg_temp.ch('status', '"submitted"', '"published"')), 'meeting', x.id)
    from public.meeting_minutes n join public.meetings x on x.id = n.meeting_id where n.id::text like 'd3e0%' and n.approved_at is not null;
  perform pg_temp.audit('fin:' || f.id, f.created_at, f.created_by, f.committee_id, 'create', 'finance_entries', f.id, f.created_by, jsonb_build_object('title', f.note, 'amount', f.amount, 'currency', f.currency, 'entry_type', f.entry_type)) from public.finance_entries f where f.id::text like 'd3e0%';
  perform pg_temp.audit('finfix:' || f.id, f.created_at + interval '1 day', f.created_by, f.committee_id, 'update', 'finance_entries', f.id, f.created_by, jsonb_build_object('title', f.note, 'changes', pg_temp.ch('amount', to_jsonb(f.amount + 40), to_jsonb(f.amount))))
    from public.finance_entries f where f.id = pg_temp.did('fin:8');
  perform pg_temp.audit('cycle', y.starts_on::timestamptz - interval '14 days', y.opened_by, null, 'create', 'awareness_cycles', y.id, null, jsonb_build_object('title', y.title)) from public.awareness_cycles y where y.id = pg_temp.did('cycle');
  perform pg_temp.audit('rep:' || r.id, y.starts_on::timestamptz + interval '9 hours', r.prepared_by, r.committee_id, 'create', 'awareness_reports', r.id, null, jsonb_build_object('title', y.title)) from public.awareness_reports r join public.awareness_cycles y on y.id = r.cycle_id where r.id::text like 'd3e0%';
  perform pg_temp.audit('repsent:' || r.id, r.submitted_at, ch.id, r.committee_id, 'status:submitted', 'awareness_reports', r.id, null, jsonb_build_object('title', y.title, 'changes', pg_temp.ch('status', '"draft"', '"submitted"')))
    from public.awareness_reports r join public.awareness_cycles y on y.id = r.cycle_id join p ch on ch.committee = r.committee_id and ch.role = 'chair' where r.id::text like 'd3e0%' and r.submitted_at is not null;
  perform pg_temp.audit('repdone:' || r.id, r.reviewed_at, r.reviewed_by, r.committee_id, 'status:' || r.status, 'awareness_reports', r.id, null, jsonb_build_object('title', y.title, 'changes', pg_temp.ch('status', '"submitted"', to_jsonb(r.status::text)) || pg_temp.ch('officer_notes', 'null', to_jsonb(r.officer_notes))))
    from public.awareness_reports r join public.awareness_cycles y on y.id = r.cycle_id where r.id::text like 'd3e0%' and r.reviewed_at is not null;
  perform pg_temp.audit('ann:' || n.id, n.published_at, n.created_by, n.committee_id, 'create', 'announcements', n.id, n.created_by, jsonb_build_object('title', n.title)) from public.announcements n where n.id::text like 'd3e0%';
  perform pg_temp.audit('req:' || q.id, q.created_at, q.user_id, q.committee_id, 'create', 'membership_requests', q.id, q.user_id, '{}'::jsonb) from public.membership_requests q where q.id::text like 'd3e0%';
end $$;

-- People the chair expects, some without an email yet, and links for the QR code tool.
insert into public.committee_roster (id, committee_id, email, full_name, suggested_role, "position")
select ('d3e0a11e-0000-4000-8000-00000000000' || n)::uuid, c.id, v.email, v.name, 'member', v.pos::public.committee_position
from (values (1, 'Bashir Tetteh', null, 'none'), (2, 'Hawa Quaye', 'hawa.quaye@example.org', 'assistant_treasurer'), (3, 'Idris Lamptey', null, 'it')) v(n, name, email, pos), public.committees c where c.slug = 'accra-sc'
on conflict (id) do nothing;
insert into public.saved_links (id, committee_id, owner_id, title, url)
select 'd3e011c0-0000-4000-8000-000000000001'::uuid, c.id, null, 'Accra referral link', 'https://example.org/join?ref=accra' from public.committees c where c.slug = 'accra-sc'
union all select 'd3e011c0-0000-4000-8000-000000000002'::uuid, p.committee_id, p.id, 'My referral link', 'https://example.org/join?ref=amina' from public.profiles p where p.email = 'amina.mensah@demo.scos.app'
on conflict (id) do nothing;

commit;

select (select count(*) from public.profiles) as people, (select count(*) from public.activities) as logs, (select count(*) from public.meetings) as meetings, (select count(*) from public.awareness_reports) as reports;
