-- Direct attacks on the database as each role. Every row must read "ok".
-- Local copies only: psql -f supabase/tests/access.sql  (nothing is kept, each try is undone)
\set QUIET on
set client_min_messages = warning;
create or replace function pg_temp.person(p_role text, p_other boolean default false) returns uuid language sql as $$
  select p.id from public.profiles p
  where p.membership_status = 'active' and case p_role
      when 'officer' then p.platform_role = 'officer'
      when 'treasurer' then p."position" = 'treasurer' and p.platform_role is distinct from 'officer'
      else p.role::text = p_role and p."position"::text = 'none' and p.platform_role is distinct from 'officer' end
    -- Someone new may still correct their own name; once confirmed it is settled.
    and (p_role <> 'member' or p.details_confirmed_at is not null)
    and (p_role = 'officer' or (p.committee_id = (select committee_id from public.profiles where email like 'amina%' limit 1)) <> p_other)
  order by p.created_at, p.id limit 1
$$;
-- p_expect: 'refused' (error or nothing changed) or 'allowed'.
create or replace function pg_temp.try(p_name text, p_as uuid, p_sql text, p_expect text) returns table (result text, name text, detail text) language plpgsql as $$
declare n int; d text := ''; got text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_as, 'role', 'authenticated')::text, true);
    set local role authenticated;
    execute p_sql; get diagnostics n = row_count;
    d := n || ' row(s)';
    raise exception 'undo' using errcode = 'P9999';
  exception when sqlstate 'P9999' then got := case when n > 0 then 'allowed' else 'refused' end;
    when others then got := 'refused'; d := sqlerrm; if p_expect = 'refused' and sqlstate in ('42601', '42703', '42P01', '42804', '22P02', '23502') then got := 'broken test'; end if;
  end;
  reset role;
  return query select case when p_as is null then 'NO SUCH PERSON' when got = p_expect then 'ok' else 'FAIL' end, p_name, left(d, 110);
end $$;
select set_config('t.member', pg_temp.person('member')::text, false), set_config('t.chair', pg_temp.person('chair')::text, false),
  set_config('t.secretary', pg_temp.person('secretary')::text, false), set_config('t.officer', pg_temp.person('officer')::text, false),
  set_config('t.committee', (select committee_id::text from public.profiles where id = pg_temp.person('member')), false),
  set_config('t.other', (select id::text from public.committees where id <> (select committee_id from public.profiles where id = pg_temp.person('member')) order by id limit 1), false) \g /dev/null
\pset format unaligned
\pset tuples_only on
\pset fieldsep ' | '
create temp view who as select current_setting('t.member')::uuid m, current_setting('t.chair')::uuid c, current_setting('t.secretary')::uuid s, current_setting('t.officer')::uuid o, current_setting('t.committee') k, current_setting('t.other') x;
select t.* from who, lateral (values
  ('secretary moves a member to another committee', s, format('select transfer_member(%L,%L)', m, x), 'refused'),
  ('chair moves self to another committee', c, format('select transfer_member(%L,%L)', c, x), 'refused'),
  ('officer moves a member', o, format('select transfer_member(%L,%L)', m, x), 'allowed'),
  ('secretary deposes the chair', s, format('select set_member_role(%L,''member'',''none'')', c), 'refused'),
  ('secretary appoints a chair', s, format('select set_member_role(%L,''chair'',''none'')', m), 'refused'),
  ('secretary reserves a chair place', s, format('insert into committee_roster (committee_id, full_name, email, suggested_role, status) values (%L,''X Y'',''xy@example.com'',''chair'',''invited'')', k), 'refused'),
  ('chair appoints a chair', c, format('select set_member_role(%L,''chair'',''none'')', m), 'allowed'),
  ('secretary gives a position', s, format('select set_member_role(%L,''member'',''treasurer'')', m), 'allowed'),
  ('chair queues any email', c, format('insert into email_events (committee_id, recipient_id, to_email, subject, template, payload, status) values (%L,%L,''a@example.com'',''Hi'',''notification'',''{}'',''queued'')', k, c), 'refused'),
  ('member writes an official notification', m, format('select notify_event(''admins'',''account'',''x'',''Your account'',''Click here'',null,%L)', k), 'refused'),
  ('member marks attendance directly', m, format('insert into attendance (meeting_id, member_id, status, marked_via) select id, %L, ''present'', ''button'' from meetings where committee_id = %L and opened_at is not null limit 1', m, k), 'refused'),
  ('member reads meeting codes', m, 'select 1 from meeting_codes', 'refused'),
  ('member reads a code hash', m, 'select 1 from meetings where session_code_hash is not null', 'refused'),
  ('member changes the name on certificates', m, format('update profiles set full_name = ''Someone Else'' where id = %L', m), 'refused'),
  ('member changes the date they joined', m, format('update profiles set joined_date = ''2020-01-01'' where id = %L', m), 'refused'),
  ('member changes own phone', m, format('update profiles set phone = ''+233200000000'' where id = %L', m), 'allowed'),
  ('member becomes chair', m, format('update profiles set role = ''chair'' where id = %L', m), 'refused'),
  ('member becomes an officer', m, format('update profiles set platform_role = ''officer'' where id = %L', m), 'refused'),
  ('member corrects a colleague', m, format('select correct_member(%L,''X Y'',''2026-01-01'')', s), 'refused'),
  ('secretary corrects a member', s, format('select correct_member(%L,''X Y'',''2026-01-01'')', m), 'allowed'),
  ('secretary corrects self', s, format('select correct_member(%L,''X Y'',''2026-01-01'')', s), 'refused'),
  ('chair writes hours directly', c, format('update hours_log set member_id = member_id where member_id in (select id from profiles where committee_id = %L)', k), 'refused'),
  ('chair edits the committee record', c, format('update committees set name = ''Hacked'' where id = %L', k), 'refused'),
  ('chair files a forged report version', c, format('insert into awareness_report_versions (report_id, version, status, created_by, snapshot) select id, 99, ''submitted'', %L, ''{}'' from awareness_reports where committee_id = %L limit 1', c, k), 'refused'),
  ('chair files another committee''s asset', c, format('insert into committee_assets (committee_id, title, category, storage_path, uploaded_by) values (%L,''x'',''other'',%L,%L)', k, x || '/secret.pdf', c), 'refused'),
  ('member forges an audit entry', m, format('insert into audit_log (actor_id, action, entity_type, source, committee_id) values (%L,''member.approved'',''profile'',''app'',%L)', m, k), 'refused'),
  ('member writes a download into the trail', m, format('insert into audit_log (actor_id, action, entity_type, source, committee_id) values (%L,''document.download'',''document'',''app'',%L)', m, k), 'refused'),
  ('member announces without saying who for', m, 'select send_announcement(''{"title":"Official notice","body":"A message of enough letters.","ask":"none"}'')', 'refused'),
  ('member announces to the committee', m, 'select send_announcement(''{"scope":"committee","title":"Official notice","body":"A message of enough letters.","ask":"none"}'')', 'refused'),
  ('chair announces to every committee', c, 'select send_announcement(''{"scope":"global","title":"Official notice","body":"A message of enough letters.","ask":"none"}'')', 'refused'),
  ('chair announces to the committee', c, 'select send_announcement(''{"scope":"committee","title":"Official notice","body":"A message of enough letters.","ask":"none"}'')', 'allowed'),
  ('member adds an outsider to a log', m, format('insert into activity_participants (activity_id, member_id, claimed_minutes) select a.id, (select id from profiles where committee_id = %L limit 1), 60 from activities a where a.created_by = %L limit 1', x, m), 'refused')
) v (n, a, q, e), lateral pg_temp.try(v.n, v.a, v.q, v.e) t;

-- Check-in from start to finish, then undone.
begin;
create function pg_temp.enter(p_as uuid, p_meeting uuid, p_code text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_as, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin r := public.check_in(p_meeting, p_code); exception when others then r := 'refused'; end;
  reset role;
  return r;
end $$;
insert into public.meetings (id, committee_id, title, scheduled_at, opened_at, session_expires_at, attendance_mode, session_code_hash, created_by)
  select '00000000-0000-4000-8000-0000000000c1', k::uuid, 'Access test', now(), now(), now() + interval '30 minutes', 'code',
    encode(sha256(convert_to('00000000-0000-4000-8000-0000000000c1:Blue42', 'UTF8')), 'hex'), c from who;
insert into public.meetings (id, committee_id, title, scheduled_at, opened_at, session_expires_at, attendance_mode, created_by)
  select '00000000-0000-4000-8000-0000000000c2', k::uuid, 'Access test over', now(), now() - interval '2 hours', now() - interval '1 hour', 'button', c from who;
create function pg_temp.says(p_name text, p_got text, p_want text) returns text language sql as $$ select case when p_got = p_want then 'ok' else 'FAIL' end || ' | ' || p_name || ' | ' || p_got $$;
select pg_temp.says('the code is not kept on the meeting', coalesce((select session_code_hash from public.meetings where id = '00000000-0000-4000-8000-0000000000c1'), 'gone'), 'gone');
select pg_temp.says('wrong code', pg_temp.enter(m, '00000000-0000-4000-8000-0000000000c1', 'nope'), 'wrong_code') from who;
select pg_temp.says('right code', pg_temp.enter(m, '00000000-0000-4000-8000-0000000000c1', ' Blue42 '), 'ok') from who;
select pg_temp.says('second time', pg_temp.enter(m, '00000000-0000-4000-8000-0000000000c1', 'Blue42'), 'already') from who;
select pg_temp.says('after check-in closes', pg_temp.enter(m, '00000000-0000-4000-8000-0000000000c2', null), 'closed') from who;
select pg_temp.says('from another committee', pg_temp.enter(pg_temp.person('member', true), '00000000-0000-4000-8000-0000000000c1', 'Blue42'), 'not_found');
select pg_temp.says('guess ' || i, pg_temp.enter(s, '00000000-0000-4000-8000-0000000000c1', 'guess' || i), case when i <= 5 then 'wrong_code' else 'too_many' end) from who, generate_series(1, 7) i;
select pg_temp.says('right code after too many guesses', pg_temp.enter(s, '00000000-0000-4000-8000-0000000000c1', 'Blue42'), 'too_many') from who;
-- A new person names themself once.
update public.profiles set details_confirmed_at = null where id = (select m from who);
delete from public.certificates where member_id = (select m from who);
select t.* from who, lateral pg_temp.try('new person gives name and date', m, format('update profiles set full_name = ''New Name'', joined_date = ''2026-12-01'' where id = %L', m), 'allowed') t;
rollback;
