-- Live RLS and lifecycle checks for meetings (M1).
-- LOCAL STACK ONLY. Everything runs in one transaction that is rolled back.
--   docker exec -i supabase_db_scos psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/meetings_rls.sql
begin;

create temp table results (n serial, label text, ok boolean, detail text);
grant all on results to authenticated;
grant usage, select on sequence results_n_seq to authenticated;

-- Run `stmt` as whoever is acting; expect 'ok', 'fail', or 'rows:N' (first column of first row).
create function pg_temp.check(label text, stmt text, expect text) returns void language plpgsql as $$
declare v text;
begin
  begin
    if expect like 'rows:%' then
      execute stmt into v;
      insert into results(label, ok, detail) values (label, coalesce(v, '0') = substr(expect, 6), 'got ' || coalesce(v, 'null'));
    else
      execute stmt;
      insert into results(label, ok, detail) values (label, expect = 'ok', 'succeeded');
    end if;
  exception when others then
    insert into results(label, ok, detail) values (label, expect = 'fail', 'error: ' || sqlerrm);
  end;
end $$;

create function pg_temp.act(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.reset() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ---------- fixtures ----------
insert into public.committees (id, name, location, chair_name, secretary_name, semester_start, semester_end)
values ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test Committee A', 'Accra', 'C', 'S', current_date, current_date + 120),
       ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test Committee B', 'Kumasi', 'C', 'S', current_date, current_date + 120);

insert into auth.users (id, email, raw_user_meta_data, aud, role)
select u.id, u.email, jsonb_build_object('full_name', u.name), 'authenticated', 'authenticated'
from (values
  ('00000000-0000-0000-0000-0000000000c1'::uuid, 'chair.a@test.local', 'Chair A'),
  ('00000000-0000-0000-0000-0000000000c2'::uuid, 'sec.a@test.local', 'Secretary A'),
  ('00000000-0000-0000-0000-0000000000c3'::uuid, 'mem.a@test.local', 'Member A'),
  ('00000000-0000-0000-0000-0000000000c4'::uuid, 'mem2.a@test.local', 'Member Two A'),
  ('00000000-0000-0000-0000-0000000000c5'::uuid, 'mem.b@test.local', 'Member B'),
  ('00000000-0000-0000-0000-0000000000c6'::uuid, 'officer@test.local', 'Officer')
) as u(id, email, name);

insert into public.profiles (id, full_name, email) select id, raw_user_meta_data->>'full_name', email from auth.users
where email like '%@test.local' on conflict (id) do nothing;

update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'chair' where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'secretary' where id = '00000000-0000-0000-0000-0000000000c2';
update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'member' where id in ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c4');
update public.profiles set committee_id = 'bbbbbbbb-0000-0000-0000-00000000000b', membership_status = 'active', role = 'member' where id = '00000000-0000-0000-0000-0000000000c5';
update public.profiles set platform_role = 'officer', membership_status = 'active' where id = '00000000-0000-0000-0000-0000000000c6';

-- ---------- fixtures: meetings in committee A ----------
-- m1: scheduled, whole committee; m2: participants only (Member A invited, Member Two A not); m3: draft
insert into public.meetings (id, committee_id, title, scheduled_at, location, created_by, status, visibility)
values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Open meeting', now() + interval '3 days', 'Room', '00000000-0000-0000-0000-0000000000c1', 'scheduled', 'committee'),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Closed meeting', now() + interval '4 days', 'Room', '00000000-0000-0000-0000-0000000000c1', 'scheduled', 'participants'),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Draft meeting', now() + interval '5 days', 'Room', '00000000-0000-0000-0000-0000000000c1', 'draft', 'committee');
insert into public.meeting_participants (meeting_id, profile_id, role) values
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c3', 'member'),
  ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c4', 'member'),
  ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c3', 'member');

-- ---------- reading ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member reads committee meeting', $q$select count(*) from meetings where id = '11111111-0000-0000-0000-000000000001'$q$, 'rows:1');
select pg_temp.check('invited member reads participants-only meeting', $q$select count(*) from meetings where id = '11111111-0000-0000-0000-000000000002'$q$, 'rows:1');
select pg_temp.check('member cannot see a draft', $q$select count(*) from meetings where id = '11111111-0000-0000-0000-000000000003'$q$, 'rows:0');
select pg_temp.check('member sees who else is invited', $q$select count(*) from meeting_participants where meeting_id = '11111111-0000-0000-0000-000000000001'$q$, 'rows:2');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check('uninvited member cannot read participants-only meeting', $q$select count(*) from meetings where id = '11111111-0000-0000-0000-000000000002'$q$, 'rows:0');
select pg_temp.check('uninvited member cannot read its invitation list', $q$select count(*) from meeting_participants where meeting_id = '11111111-0000-0000-0000-000000000002'$q$, 'rows:0');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c5');
select pg_temp.check('other committee cannot read meetings', $q$select count(*) from meetings where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'rows:0');
select pg_temp.check('other committee cannot read invitations', $q$select count(*) from meeting_participants where meeting_id = '11111111-0000-0000-0000-000000000001'$q$, 'rows:0');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary sees the draft', $q$select count(*) from meetings where id = '11111111-0000-0000-0000-000000000003'$q$, 'rows:1');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('officer reads committee meetings', $q$select count(*) from meetings where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a' and status <> 'draft'$q$, 'rows:2');
select pg_temp.reset();

-- ---------- answering ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member answers own invitation', $q$with u as (update meeting_participants set rsvp = 'declined' where meeting_id = '11111111-0000-0000-0000-000000000001' and profile_id = auth.uid() returning 1) select count(*) from u$q$, 'rows:1');
select pg_temp.check('answer is time-stamped', $q$select (responded_at is not null)::text from meeting_participants where meeting_id = '11111111-0000-0000-0000-000000000001' and profile_id = auth.uid()$q$, 'rows:true');
select pg_temp.check('member cannot answer for someone else', $q$with u as (update meeting_participants set rsvp = 'accepted' where meeting_id = '11111111-0000-0000-0000-000000000001' and profile_id = '00000000-0000-0000-0000-0000000000c4' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.check('member cannot promote themselves to chair', $q$update meeting_participants set role = 'chair' where meeting_id = '11111111-0000-0000-0000-000000000001' and profile_id = auth.uid()$q$, 'fail');
select pg_temp.check('member cannot invite people', $q$insert into meeting_participants (meeting_id, profile_id) values ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c4')$q$, 'fail');
select pg_temp.check('member cannot reschedule', $q$with u as (update meetings set scheduled_at = scheduled_at + interval '1 day' where id = '11111111-0000-0000-0000-000000000001' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.check('RSVP records no attendance', $q$select count(*) from attendance where meeting_id = '11111111-0000-0000-0000-000000000001'$q$, 'rows:0');
select pg_temp.reset();

-- ---------- organising ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair cannot invite someone from another committee', $q$insert into meeting_participants (meeting_id, profile_id) values ('11111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c5')$q$, 'fail');
select pg_temp.check('chair invites a committee member', $q$insert into meeting_participants (meeting_id, profile_id) values ('11111111-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c4')$q$, 'ok');
select pg_temp.check('draft cannot jump to completed', $q$update meetings set status = 'completed' where id = '11111111-0000-0000-0000-000000000003'$q$, 'fail');
select pg_temp.check('draft can be published', $q$update meetings set status = 'scheduled' where id = '11111111-0000-0000-0000-000000000003'$q$, 'ok');
select pg_temp.check('opening check-in moves status to open', $q$with u as (update meetings set opened_at = now() where id = '11111111-0000-0000-0000-000000000001' returning status) select status from u$q$, 'rows:open');
select pg_temp.check('closing check-in completes the meeting', $q$with u as (update meetings set closed_at = now() where id = '11111111-0000-0000-0000-000000000001' returning status) select status from u$q$, 'rows:completed');
select pg_temp.check('a held meeting cannot be moved', $q$update meetings set scheduled_at = scheduled_at + interval '1 day' where id = '11111111-0000-0000-0000-000000000001'$q$, 'fail');
select pg_temp.check('a held meeting cannot be cancelled', $q$update meetings set status = 'cancelled' where id = '11111111-0000-0000-0000-000000000001'$q$, 'fail');
select pg_temp.check('cancelling stamps the time', $q$with u as (update meetings set status = 'cancelled', cancelled_reason = 'x' where id = '11111111-0000-0000-0000-000000000002' returning (cancelled_at is not null)::text) select * from u$q$, 'rows:true');
select pg_temp.check('a cancelled meeting stays cancelled', $q$update meetings set status = 'scheduled' where id = '11111111-0000-0000-0000-000000000002'$q$, 'fail');
select pg_temp.check('only https links are stored', $q$update meetings set join_url = 'http://example.com' where id = '11111111-0000-0000-0000-000000000003'$q$, 'fail');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('no answers once a meeting is over', $q$update meeting_participants set rsvp = 'accepted' where meeting_id = '11111111-0000-0000-0000-000000000001' and profile_id = auth.uid()$q$, 'fail');
select pg_temp.reset();

-- A meeting's named minute-taker can run it without an admin role.
update public.meetings set secretary_id = '00000000-0000-0000-0000-0000000000c4' where id = '11111111-0000-0000-0000-000000000003';
select pg_temp.act('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check('named minute-taker can manage their meeting', $q$select can_manage_meeting('11111111-0000-0000-0000-000000000003')::text$q$, 'rows:true');
select pg_temp.check('named minute-taker can move it', $q$with u as (update meetings set scheduled_at = scheduled_at + interval '1 hour' where id = '11111111-0000-0000-0000-000000000003' returning 1) select count(*) from u$q$, 'rows:1');
select pg_temp.check('but not other meetings', $q$select can_manage_meeting('11111111-0000-0000-0000-000000000002')::text$q$, 'rows:false');
select pg_temp.reset();

\pset format aligned
select n, case when ok then 'PASS' else 'FAIL' end as result, label, detail from results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from results;
rollback;
