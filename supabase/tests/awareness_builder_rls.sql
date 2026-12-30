-- Live RLS and guard checks for the Awareness builder and security hardening.
-- LOCAL STACK ONLY. Everything runs in one transaction that is rolled back.
--   docker exec -i supabase_db_scos psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/awareness_builder_rls.sql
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
update public.profiles set committee_id = 'bbbbbbbb-0000-0000-0000-00000000000b', membership_status = 'active', role = 'member', platform_role = 'officer' where id = '00000000-0000-0000-0000-0000000000c6';

-- ---------- officer opens the cycle ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('officer opens cycle',
  $q$insert into awareness_cycles (id, title, starts_on, ends_on, deadline, opened_by) values ('cccccccc-0000-0000-0000-00000000000c', 'Test cycle', current_date, current_date + 30, now() + interval '30 days', '00000000-0000-0000-0000-0000000000c6')$q$, 'ok');
select pg_temp.reset();

-- ---------- member A starts and adds evidence ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member starts report as draft',
  $q$insert into awareness_reports (id, cycle_id, committee_id, status) values ('dddddddd-0000-0000-0000-00000000000d', 'cccccccc-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-00000000000a', 'draft')$q$, 'ok');
select pg_temp.check('member cannot start report as submitted',
  $q$insert into awareness_reports (cycle_id, committee_id, status) values ('cccccccc-0000-0000-0000-00000000000c', 'bbbbbbbb-0000-0000-0000-00000000000b', 'submitted')$q$, 'fail');
select pg_temp.check('member adds own evidence',
  $q$insert into awareness_entries (id, cycle_id, committee_id, author_id, kind, title) values ('eeeeeeee-0000-0000-0000-00000000000e', 'cccccccc-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c3', 'team_activity', 'School talk')$q$, 'ok');
select pg_temp.check('member cannot add evidence as someone else',
  $q$insert into awareness_entries (cycle_id, committee_id, author_id, kind, title) values ('cccccccc-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c4', 'team_activity', 'Forged')$q$, 'fail');
select pg_temp.check('member tags a teammate',
  $q$insert into awareness_entry_members (entry_id, profile_id, added_by) values ('eeeeeeee-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000c3')$q$, 'ok');
select pg_temp.check('member cannot tag someone from another committee',
  $q$insert into awareness_entry_members (entry_id, profile_id, added_by) values ('eeeeeeee-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000c3')$q$, 'fail');
select pg_temp.check('member cannot include own evidence',
  $q$update awareness_entries set status = 'included' where id = 'eeeeeeee-0000-0000-0000-00000000000e'$q$, 'fail');
select pg_temp.check('member uploads a photo record',
  $q$insert into documents (id, committee_id, owner_id, entity_type, entity_id, kind, storage_ref, name, mime, size_bytes, caption) values ('ffffffff-0000-0000-0000-00000000000f', 'aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c3', 'awareness_entry', 'eeeeeeee-0000-0000-0000-00000000000e', 'image', 'aaaaaaaa-0000-0000-0000-00000000000a/awareness/ffffffff-0000-0000-0000-00000000000f.jpg', 'x.jpg', 'image/jpeg', 10, 'Opening')$q$, 'ok');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check('tagged member confirms', $q$with u as (update awareness_entry_members set confirmed = true where entry_id = 'eeeeeeee-0000-0000-0000-00000000000e' and profile_id = '00000000-0000-0000-0000-0000000000c4' returning 1) select count(*) from u$q$, 'rows:1');
select pg_temp.check('teammate cannot edit someone else''s evidence', $q$with u as (update awareness_entries set title = 'Hijacked' where id = 'eeeeeeee-0000-0000-0000-00000000000e' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.reset();

-- ---------- other committee and officer cannot see drafts ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c5');
select pg_temp.check('other committee sees no evidence', $q$select count(*) from awareness_entries where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'rows:0');
select pg_temp.check('other committee sees no photos', $q$select count(*) from documents where id = 'ffffffff-0000-0000-0000-00000000000f'$q$, 'rows:0');
select pg_temp.check('other committee sees no report', $q$select count(*) from awareness_reports where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'rows:0');
select pg_temp.check('progress shows only own committee', $q$select count(*) from awareness_progress('cccccccc-0000-0000-0000-00000000000c') where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'rows:0');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('officer cannot read draft evidence', $q$select count(*) from awareness_entries where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'rows:0');
select pg_temp.check('officer cannot read draft photos', $q$select count(*) from documents where id = 'ffffffff-0000-0000-0000-00000000000f'$q$, 'rows:0');
select pg_temp.check('officer sees live progress counts', $q$select entries from awareness_progress('cccccccc-0000-0000-0000-00000000000c') where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'rows:1');
select pg_temp.reset();

-- ---------- curation and sections ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary includes evidence', $q$update awareness_entries set status = 'included' where id = 'eeeeeeee-0000-0000-0000-00000000000e'$q$, 'ok');
select pg_temp.check('secretary seeds a section',
  $q$insert into awareness_report_sections (id, report_id, key, title, position, source, required) values ('99999999-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-00000000000d', 'summary', 'Executive summary', 0, 'narrative', true)$q$, 'ok');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member writes a section', $q$with u as (update awareness_report_sections set body = '{"type":"doc","content":[]}', locked_by = '00000000-0000-0000-0000-0000000000c3', locked_at = now() where id = '99999999-0000-0000-0000-000000000001' returning 1) select count(*) from u$q$, 'rows:1');
select pg_temp.check('included evidence cannot be deleted by its author', $q$with d as (delete from awareness_entries where id = 'eeeeeeee-0000-0000-0000-00000000000e' returning 1) select count(*) from d$q$, 'rows:0');
select pg_temp.check('member comments with a mention',
  $q$insert into awareness_comments (id, report_id, section_key, author_id, body, mentions) values ('88888888-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-00000000000d', 'summary', '00000000-0000-0000-0000-0000000000c3', 'Add the reach figure', array['00000000-0000-0000-0000-0000000000c2'::uuid])$q$, 'ok');
select pg_temp.check('member cannot submit', $q$with u as (update awareness_reports set status = 'submitted' where id = 'dddddddd-0000-0000-0000-00000000000d' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.reset();

-- ---------- internal sign-off ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary sends to chair', $q$update awareness_reports set internal_status = 'chair_review', prepared_by = '00000000-0000-0000-0000-0000000000c2' where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'ok');
select pg_temp.check('secretary cannot approve', $q$update awareness_reports set internal_status = 'ready' where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'fail');
select pg_temp.check('secretary cannot submit before approval', $q$update awareness_reports set status = 'submitted' where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'fail');
select pg_temp.check('secretary cannot forge approver', $q$update awareness_reports set chair_approved_by = '00000000-0000-0000-0000-0000000000c1' where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'fail');
select pg_temp.check('committee cannot extend own deadline', $q$update awareness_reports set deadline_override = now() + interval '60 days' where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'fail');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair approves', $q$update awareness_reports set internal_status = 'ready' where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'ok');
select pg_temp.check('approver recorded as chair', $q$select (chair_approved_by = '00000000-0000-0000-0000-0000000000c1')::text from awareness_reports where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'rows:true');
select pg_temp.check('chair submits', $q$update awareness_reports set status = 'submitted', version = 1 where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'ok');
select pg_temp.reset();

-- ---------- after submission ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('no new evidence once submitted',
  $q$insert into awareness_entries (cycle_id, committee_id, author_id, kind, title) values ('cccccccc-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c3', 'team_activity', 'Late addition')$q$, 'fail');
select pg_temp.check('sections frozen once submitted', $q$with u as (update awareness_report_sections set body = '{"type":"doc"}' where id = '99999999-0000-0000-0000-000000000001' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('officer reads submitted evidence', $q$select count(*) from awareness_entries where committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a'$q$, 'rows:1');
select pg_temp.check('officer sees submitted photos', $q$select count(*) from documents where id = 'ffffffff-0000-0000-0000-00000000000f'$q$, 'rows:1');
select pg_temp.check('officer comments', $q$insert into awareness_comments (report_id, section_key, author_id, body, from_officer) values ('dddddddd-0000-0000-0000-00000000000d', 'summary', '00000000-0000-0000-0000-0000000000c6', 'Please add photos of the masjid visit', true)$q$, 'ok');
select pg_temp.check('officer returns and resets sign-off', $q$update awareness_reports set status = 'returned', officer_notes = 'More photos', internal_status = 'compiling', chair_approved_by = null, chair_approved_at = null where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'ok');
select pg_temp.check('officer extends deadline', $q$update awareness_reports set deadline_override = now() + interval '40 days' where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'ok');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary resends a returned report to the chair', $q$update awareness_reports set internal_status = 'chair_review' where id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'ok');
select pg_temp.check('evidence can be added again once returned',
  $q$insert into awareness_entries (cycle_id, committee_id, author_id, kind, title) values ('cccccccc-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c2', 'promo_post', 'Instagram post')$q$, 'ok');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c5');
select pg_temp.check('other committee sees no comments', $q$select count(*) from awareness_comments where report_id = 'dddddddd-0000-0000-0000-00000000000d'$q$, 'rows:0');
select pg_temp.reset();

-- ---------- directory ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member sees teammates in directory', $q$select count(*) from committee_directory()$q$, 'rows:4');
select pg_temp.check('member cannot list another committee', $q$select count(*) from committee_directory('bbbbbbbb-0000-0000-0000-00000000000b')$q$, 'rows:0');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('officer lists a named committee', $q$select count(*) from committee_directory('aaaaaaaa-0000-0000-0000-00000000000a')$q$, 'rows:4');
select pg_temp.reset();

-- ---------- security hardening ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('nobody signed in can use up the limits', $q$select hit_rate_limit('t:1', 2, 60)$q$, 'fail');
select pg_temp.reset();
select pg_temp.check('rate limit allows first hit', $q$select hit_rate_limit('t:1', 2, 60)::text$q$, 'rows:true');
select pg_temp.check('rate limit allows second hit', $q$select hit_rate_limit('t:1', 2, 60)::text$q$, 'rows:true');
select pg_temp.check('rate limit blocks third hit', $q$select hit_rate_limit('t:1', 2, 60)::text$q$, 'rows:false');
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('rate limit table not readable', $q$select count(*) from rate_limit_hits$q$, 'rows:0');
select pg_temp.reset();

select pg_temp.check('documents bucket is private', $q$select public::text from storage.buckets where id = 'documents'$q$, 'rows:false');

\pset format aligned
select n, case when ok then 'PASS' else 'FAIL' end as result, label, detail from results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from results;
rollback;
