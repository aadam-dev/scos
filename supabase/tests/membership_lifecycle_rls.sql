-- Live checks for the membership lifecycle: suspension and removal remove access; approvals,
-- roles and transfers go through checked functions with a history.
-- LOCAL STACK ONLY. Everything runs in one transaction that is rolled back.
--   docker exec -i supabase_db_scos psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/membership_lifecycle_rls.sql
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
  ('00000000-0000-0000-0000-0000000000c6'::uuid, 'officer@test.local', 'Officer'),
  ('00000000-0000-0000-0000-0000000000c7'::uuid, 'chair.b@test.local', 'Chair B'),
  ('00000000-0000-0000-0000-0000000000c8'::uuid, 'applicant@test.local', 'Applicant'),
  ('00000000-0000-0000-0000-0000000000c9'::uuid, 'applicant.b@test.local', 'Applicant B')
) as u(id, email, name);

insert into public.profiles (id, full_name, email) select id, raw_user_meta_data->>'full_name', email from auth.users
where email like '%@test.local' on conflict (id) do nothing;

update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'chair' where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'secretary' where id = '00000000-0000-0000-0000-0000000000c2';
update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'member' where id in ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c4');
update public.profiles set committee_id = 'bbbbbbbb-0000-0000-0000-00000000000b', membership_status = 'active', role = 'member' where id = '00000000-0000-0000-0000-0000000000c5';
update public.profiles set platform_role = 'officer', membership_status = 'active' where id = '00000000-0000-0000-0000-0000000000c6';

update public.profiles set committee_id = 'bbbbbbbb-0000-0000-0000-00000000000b', membership_status = 'active', role = 'chair' where id = '00000000-0000-0000-0000-0000000000c7';


insert into public.meetings (id, committee_id, title, scheduled_at, location, created_by, status)
values ('44444444-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Committee A meeting', now() + interval '3 days', 'Room', '00000000-0000-0000-0000-0000000000c1', 'scheduled');
-- Applicants: pending, no committee yet; one asks to join A, the other B.
insert into public.membership_requests (id, committee_id, user_id) values
  ('55555555-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c8'),
  ('55555555-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c9');

-- ---------- nobody changes their own membership directly ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c8');
select pg_temp.check('applicant cannot approve themselves', $q$update profiles set membership_status = 'active', committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a' where id = auth.uid()$q$, 'fail');
select pg_temp.check('applicant cannot decide their own request', $q$select decide_membership_request('55555555-0000-0000-0000-000000000001', true)$q$, 'fail');
select pg_temp.check('applicant still edits their own name', $q$update profiles set full_name = 'Applicant Renamed' where id = auth.uid()$q$, 'ok');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member cannot change their own status', $q$update profiles set membership_status = 'former' where id = auth.uid()$q$, 'fail');
select pg_temp.check('member cannot suspend a teammate', $q$select set_member_status('00000000-0000-0000-0000-0000000000c4', 'suspended', 'no reason')$q$, 'fail');
select pg_temp.check('member cannot give a teammate a role', $q$select set_member_role('00000000-0000-0000-0000-0000000000c4', 'secretary', 'none')$q$, 'fail');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair cannot edit another member''s role directly', $q$with u as (update profiles set role = 'secretary' where id = '00000000-0000-0000-0000-0000000000c3' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.reset();

-- ---------- join requests ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair can read the applicant asking to join', $q$select full_name from profiles where id = '00000000-0000-0000-0000-0000000000c8'$q$, 'rows:Applicant Renamed');
select pg_temp.check('chair cannot read another committee''s applicant', $q$select count(*) from profiles where id = '00000000-0000-0000-0000-0000000000c9'$q$, 'rows:0');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('an ordinary member cannot read applicants', $q$select count(*) from profiles where id = '00000000-0000-0000-0000-0000000000c8'$q$, 'rows:0');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair cannot decide another committee''s request', $q$select decide_membership_request('55555555-0000-0000-0000-000000000002', true)$q$, 'fail');
select pg_temp.check('chair approves a request', $q$select decide_membership_request('55555555-0000-0000-0000-000000000001', true)$q$, 'rows:approved');
select pg_temp.check('a request is decided only once', $q$select decide_membership_request('55555555-0000-0000-0000-000000000001', false)$q$, 'fail');
select pg_temp.reset();
select pg_temp.check('approval really makes them a member', $q$select membership_status || ':' || committee_id::text from profiles where id = '00000000-0000-0000-0000-0000000000c8'$q$, 'rows:active:aaaaaaaa-0000-0000-0000-00000000000a');
select pg_temp.act('00000000-0000-0000-0000-0000000000c8');
select pg_temp.check('the new member can see committee meetings', $q$select count(*) from meetings where id = '44444444-0000-0000-0000-000000000001'$q$, 'rows:1');
select pg_temp.check('the new member sees their own history', $q$select string_agg(action, ',') from membership_events where profile_id = auth.uid()$q$, 'rows:approved');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c7');
select pg_temp.check('chair B rejects their applicant', $q$select decide_membership_request('55555555-0000-0000-0000-000000000002', false)$q$, 'rows:rejected');
select pg_temp.reset();
select pg_temp.check('a rejected applicant stays outside', $q$select membership_status::text || ':' || coalesce(committee_id::text, 'none') from profiles where id = '00000000-0000-0000-0000-0000000000c9'$q$, 'rows:pending_review:none');

-- ---------- suspension ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('a suspension needs a reason', $q$select set_member_status('00000000-0000-0000-0000-0000000000c3', 'suspended', ' ')$q$, 'fail');
select pg_temp.check('secretary suspends a member with a reason', $q$select set_member_status('00000000-0000-0000-0000-0000000000c3', 'suspended', 'Under review after a complaint')$q$, 'rows:suspended');
select pg_temp.check('secretary cannot suspend the chair', $q$select set_member_status('00000000-0000-0000-0000-0000000000c1', 'suspended', 'Disagreement')$q$, 'fail');
select pg_temp.check('nobody changes their own membership', $q$select set_member_status(auth.uid(), 'former', 'Leaving')$q$, 'fail');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c7');
select pg_temp.check('another committee''s chair cannot reinstate them', $q$select set_member_status('00000000-0000-0000-0000-0000000000c3', 'active')$q$, 'fail');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('suspended member sees no committee meetings', $q$select count(*) from meetings where id = '44444444-0000-0000-0000-000000000001'$q$, 'rows:0');
select pg_temp.check('suspended member reads no committee profiles', $q$select count(*) from profiles where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a' and id <> auth.uid()$q$, 'rows:0');
select pg_temp.check('suspended member still reads their own profile and the reason', $q$select status_reason from profiles where id = auth.uid()$q$, 'rows:Under review after a complaint');
select pg_temp.check('suspended member cannot reinstate themselves', $q$update profiles set membership_status = 'active' where id = auth.uid()$q$, 'fail');
select pg_temp.reset();

-- A suspended chair loses admin rights too (officer suspends them).
select pg_temp.act('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('officer suspends the chair of B', $q$select set_member_status('00000000-0000-0000-0000-0000000000c7', 'suspended', 'Pending investigation')$q$, 'rows:suspended');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c7');
select pg_temp.check('suspended chair is no longer an admin', $q$select is_committee_admin()::text$q$, 'rows:false');
select pg_temp.check('suspended chair cannot decide requests', $q$select set_member_status('00000000-0000-0000-0000-0000000000c5', 'suspended', 'Retaliation')$q$, 'fail');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair reinstates the member', $q$select set_member_status('00000000-0000-0000-0000-0000000000c3', 'active')$q$, 'rows:reinstated');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('reinstated member sees meetings again', $q$select count(*) from meetings where id = '44444444-0000-0000-0000-000000000001'$q$, 'rows:1');
select pg_temp.reset();

-- ---------- roles ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair names a vice chair', $q$select set_member_role('00000000-0000-0000-0000-0000000000c4', 'member', 'vice_chair', 'Elected 2026')$q$, 'rows:changed');
select pg_temp.reset();
select pg_temp.check('the position is set', $q$select "position"::text from profiles where id = '00000000-0000-0000-0000-0000000000c4'$q$, 'rows:vice_chair');
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary cannot make themselves chair', $q$select set_member_role(auth.uid(), 'chair', 'none')$q$, 'fail');
select pg_temp.check('secretary can step down', $q$select set_member_role(auth.uid(), 'member', 'none', 'End of term')$q$, 'rows:changed');
select pg_temp.check('after stepping down they are no longer an admin', $q$select is_committee_admin()::text$q$, 'rows:false');
select pg_temp.reset();

-- ---------- removal ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('removal needs a reason', $q$select set_member_status('00000000-0000-0000-0000-0000000000c4', 'former')$q$, 'fail');
select pg_temp.check('chair removes a member from the committee', $q$select set_member_status('00000000-0000-0000-0000-0000000000c4', 'former', 'Graduated')$q$, 'rows:offboarded');
select pg_temp.reset();
select pg_temp.check('removal clears their role and position but keeps the committee for the record', $q$select role || ':' || "position" || ':' || committee_id::text from profiles where id = '00000000-0000-0000-0000-0000000000c4'$q$, 'rows:member:none:aaaaaaaa-0000-0000-0000-00000000000a');
select pg_temp.act('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check('a former member sees no committee meetings', $q$select count(*) from meetings where id = '44444444-0000-0000-0000-000000000001'$q$, 'rows:0');
select pg_temp.reset();

-- ---------- transfers ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('a chair cannot move a member to another committee', $q$select transfer_member('00000000-0000-0000-0000-0000000000c3', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Moved to Kumasi')$q$, 'fail');
select pg_temp.check('chair cannot transfer someone who is not theirs', $q$select transfer_member('00000000-0000-0000-0000-0000000000c5', 'aaaaaaaa-0000-0000-0000-00000000000a')$q$, 'fail');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('an officer moves a member to B', $q$select transfer_member('00000000-0000-0000-0000-0000000000c3', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Moved to Kumasi')$q$, 'rows:transferred');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('the transferred member no longer sees A''s meetings', $q$select count(*) from meetings where id = '44444444-0000-0000-0000-000000000001'$q$, 'rows:0');
select pg_temp.check('their history follows them', $q$select string_agg(action, ',' order by created_at) from membership_events where profile_id = auth.uid()$q$, 'rows:suspended,reinstated,transferred_out,transferred_in');
select pg_temp.reset();

-- ---------- who reads the history ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c5');
select pg_temp.check('an ordinary member of B reads only their own history', $q$select count(*) from membership_events where profile_id <> auth.uid()$q$, 'rows:0');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair A reads A''s history', $q$select count(*) > 3 from membership_events where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'rows:true');
select pg_temp.check('nobody writes history directly', $q$insert into membership_events (profile_id, action) values (auth.uid(), 'approved')$q$, 'fail');
select pg_temp.reset();

\pset format aligned
select n, case when ok then 'PASS' else 'FAIL' end as result, label, detail from results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from results;
rollback;
