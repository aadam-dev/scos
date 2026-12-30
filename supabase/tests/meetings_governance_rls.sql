-- Live RLS and workflow checks for meetings M4: minutes sign-off, register, documents, decisions.
-- LOCAL STACK ONLY. Everything runs in one transaction that is rolled back.
--   docker exec -i supabase_db_scos psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/meetings_governance_rls.sql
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
  ('00000000-0000-0000-0000-0000000000c7'::uuid, 'chair.b@test.local', 'Chair B')
) as u(id, email, name);

insert into public.profiles (id, full_name, email) select id, raw_user_meta_data->>'full_name', email from auth.users
where email like '%@test.local' on conflict (id) do nothing;

update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'chair' where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'secretary' where id = '00000000-0000-0000-0000-0000000000c2';
update public.profiles set committee_id = 'aaaaaaaa-0000-0000-0000-00000000000a', membership_status = 'active', role = 'member' where id in ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c4');
update public.profiles set committee_id = 'bbbbbbbb-0000-0000-0000-00000000000b', membership_status = 'active', role = 'member' where id = '00000000-0000-0000-0000-0000000000c5';
update public.profiles set platform_role = 'officer', membership_status = 'active' where id = '00000000-0000-0000-0000-0000000000c6';

update public.profiles set committee_id = 'bbbbbbbb-0000-0000-0000-00000000000b', membership_status = 'active', role = 'chair' where id = '00000000-0000-0000-0000-0000000000c7';

-- m1: held, whole committee. m2: held, chosen invitees (Member A only). Minutes: m1 by the secretary, m2 by the chair.
insert into public.meetings (id, committee_id, title, scheduled_at, location, created_by, status, visibility)
values
  ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Held meeting', now() - interval '2 days', 'Room', '00000000-0000-0000-0000-0000000000c1', 'scheduled', 'committee'),
  ('22222222-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Closed meeting', now() - interval '1 day', 'Room', '00000000-0000-0000-0000-0000000000c1', 'scheduled', 'participants');
update public.meetings set opened_at = now() - interval '2 days' where id in ('22222222-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000002');
update public.meetings set closed_at = now() - interval '1 day' where id in ('22222222-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000002');
insert into public.meeting_participants (meeting_id, profile_id) values
  ('22222222-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c3');

-- ---------- minutes written by the secretary ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary starts minutes', $q$insert into meeting_minutes (meeting_id, summary, created_by, structured_minutes) values ('22222222-0000-0000-0000-000000000001', 'x', auth.uid(), '{"agenda_items":[{"order":1,"topic":"Budget","decisions":"Approve 400"}]}')$q$, 'ok');
select pg_temp.check('a start cannot be published straight away', $q$select status from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:draft');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member cannot read draft minutes', $q$select count(*) from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:0');
select pg_temp.check('member cannot write minutes', $q$with u as (update meeting_minutes set summary = 'y' where meeting_id = '22222222-0000-0000-0000-000000000001' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c7');
select pg_temp.check('another committee''s chair cannot read them', $q$select count(*) from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:0');
select pg_temp.check('another committee''s chair cannot write them', $q$with u as (update meeting_minutes set summary = 'hijack' where meeting_id = '22222222-0000-0000-0000-000000000001' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.check('another committee''s chair cannot start them', $q$insert into meeting_minutes (meeting_id, summary, created_by) values ('22222222-0000-0000-0000-000000000002', 'x', auth.uid())$q$, 'fail');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary cannot publish directly', $q$update meeting_minutes set status = 'published' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'fail');
select pg_temp.check('secretary sends for sign-off', $q$update meeting_minutes set status = 'submitted' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'ok');
select pg_temp.check('no edits while waiting for sign-off', $q$update meeting_minutes set summary = 'changed' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'fail');
select pg_temp.check('the writer cannot sign off', $q$update meeting_minutes set status = 'published' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'fail');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member cannot read minutes waiting for sign-off', $q$select count(*) from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:0');
select pg_temp.check('member cannot sign off', $q$with u as (update meeting_minutes set status = 'published' where meeting_id = '22222222-0000-0000-0000-000000000001' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair reads them', $q$select status from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:submitted');
select pg_temp.check('chair must say why when sending back', $q$update meeting_minutes set status = 'returned' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'fail');
select pg_temp.check('chair sends back with a note', $q$update meeting_minutes set status = 'returned', return_note = 'Add the amount' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'ok');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary fixes returned minutes', $q$update meeting_minutes set summary = 'fixed' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'ok');
select pg_temp.check('resending makes version 2', $q$with u as (update meeting_minutes set status = 'submitted' where meeting_id = '22222222-0000-0000-0000-000000000001' returning version) select version from u$q$, 'rows:2');
select pg_temp.check('the note is cleared on resending', $q$select coalesce(return_note, 'none') from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:none');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair cannot forge the approver', $q$with u as (update meeting_minutes set status = 'published', approved_by = '00000000-0000-0000-0000-0000000000c3' where meeting_id = '22222222-0000-0000-0000-000000000001' returning approved_by::text) select * from u$q$, 'rows:00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('published minutes are stamped', $q$select (published_at is not null and approved_at is not null)::text from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:true');
select pg_temp.check('published minutes cannot be edited', $q$update meeting_minutes set summary = 'later' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'fail');
select pg_temp.check('published minutes cannot be reopened', $q$update meeting_minutes set status = 'draft' where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'fail');
select pg_temp.check('history has every step', $q$select string_agg(action, ',' order by created_at) from meeting_minutes_revisions where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:started,submitted,returned,submitted,published');
select pg_temp.reset();

select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member reads signed-off minutes', $q$select count(*) from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000001'$q$, 'rows:1');
select pg_temp.check('member cannot read the history', $q$select count(*) from meeting_minutes_revisions$q$, 'rows:0');
select pg_temp.reset();

-- ---------- minutes written by the chair: the vice chair signs off ----------
update public.profiles set position = 'vice_chair' where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.act('00000000-0000-0000-0000-0000000000c1');
select pg_temp.check('chair writes minutes', $q$insert into meeting_minutes (meeting_id, summary, created_by) values ('22222222-0000-0000-0000-000000000002', 'x', auth.uid())$q$, 'ok');
select pg_temp.check('chair sends them', $q$update meeting_minutes set status = 'submitted' where meeting_id = '22222222-0000-0000-0000-000000000002'$q$, 'ok');
select pg_temp.check('chair cannot sign off their own', $q$update meeting_minutes set status = 'published' where meeting_id = '22222222-0000-0000-0000-000000000002'$q$, 'fail');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('secretary cannot sign off the chair''s minutes', $q$update meeting_minutes set status = 'published' where meeting_id = '22222222-0000-0000-0000-000000000002'$q$, 'fail');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check('vice chair reads them', $q$select count(*) from meeting_minutes where meeting_id = '22222222-0000-0000-0000-000000000002'$q$, 'rows:1');
select pg_temp.check('vice chair signs them off', $q$update meeting_minutes set status = 'published' where meeting_id = '22222222-0000-0000-0000-000000000002'$q$, 'ok');
select pg_temp.reset();

-- ---------- decision register ----------
insert into public.meeting_resolutions (meeting_id, committee_id, agenda_order, seq, text)
values ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 1, 1, 'Approve 400'),
       ('22222222-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', 1, 1, 'Closed decision');
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member reads decisions of meetings they can see', $q$select count(*) from meeting_resolutions$q$, 'rows:2');
select pg_temp.check('member cannot add decisions', $q$insert into meeting_resolutions (meeting_id, committee_id, agenda_order, seq, text) values ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 9, 1, 'fake')$q$, 'fail');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c5');
select pg_temp.check('other committee sees no decisions', $q$select count(*) from meeting_resolutions$q$, 'rows:0');
select pg_temp.reset();
update public.profiles set position = 'none' where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.act('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check('uninvited member sees only the open meeting''s decisions', $q$select count(*) from meeting_resolutions$q$, 'rows:1');
select pg_temp.reset();

-- ---------- attendance register ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('organiser records an absence', $q$insert into attendance (meeting_id, member_id, status, marked_via) values ('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c3', 'absent', 'button')$q$, 'ok');
select pg_temp.check('it is marked as recorded by an organiser', $q$select source || ':' || (recorded_by = auth.uid())::text from attendance where meeting_id = '22222222-0000-0000-0000-000000000001' and member_id = '00000000-0000-0000-0000-0000000000c3'$q$, 'rows:manual:true');
select pg_temp.check('a change needs a reason', $q$update attendance set status = 'present' where meeting_id = '22222222-0000-0000-0000-000000000001' and member_id = '00000000-0000-0000-0000-0000000000c3'$q$, 'fail');
select pg_temp.check('a change with a reason is kept', $q$with u as (update attendance set status = 'present', correction_reason = 'Arrived late, phone off' where meeting_id = '22222222-0000-0000-0000-000000000001' and member_id = '00000000-0000-0000-0000-0000000000c3' returning (corrected_at is not null)::text) select * from u$q$, 'rows:true');
select pg_temp.check('the same reason cannot cover a second change', $q$update attendance set status = 'excused' where meeting_id = '22222222-0000-0000-0000-000000000001' and member_id = '00000000-0000-0000-0000-0000000000c3'$q$, 'fail');
select pg_temp.check('organiser cannot record someone from another committee', $q$insert into attendance (meeting_id, member_id, status, marked_via) values ('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c5', 'absent', 'button')$q$, 'fail');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member cannot record a teammate', $q$insert into attendance (meeting_id, member_id, status, marked_via) values ('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c4', 'present', 'button')$q$, 'fail');
select pg_temp.check('member sees their own record only', $q$select count(*) from attendance$q$, 'rows:1');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c7');
select pg_temp.check('another committee''s chair cannot change the register', $q$with u as (update attendance set status = 'absent', correction_reason = 'x' where meeting_id = '22222222-0000-0000-0000-000000000001' returning 1) select count(*) from u$q$, 'rows:0');
select pg_temp.reset();

-- ---------- meeting documents ----------
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member cannot attach to a meeting', $q$insert into documents (id, committee_id, owner_id, entity_type, entity_id, storage_ref, name, mime, size_bytes) values ('33333333-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-00000000000a', auth.uid(), 'meeting', '22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a/meeting/33333333-0000-0000-0000-000000000009.pdf', 'y.pdf', 'application/pdf', 1)$q$, 'fail');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check('organiser attaches an open document', $q$insert into documents (id, committee_id, owner_id, entity_type, entity_id, storage_ref, name, mime, size_bytes, access) values ('33333333-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', auth.uid(), 'meeting', '22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a/meeting/33333333-0000-0000-0000-000000000001.pdf', 'agenda.pdf', 'application/pdf', 1, 'committee')$q$, 'ok');
select pg_temp.check('organiser attaches an invited-only document', $q$insert into documents (id, committee_id, owner_id, entity_type, entity_id, storage_ref, name, mime, size_bytes, access) values ('33333333-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', auth.uid(), 'meeting', '22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a/meeting/33333333-0000-0000-0000-000000000002.pdf', 'budget.pdf', 'application/pdf', 1, 'participants')$q$, 'ok');
select pg_temp.check('organiser attaches an organisers-only document', $q$insert into documents (id, committee_id, owner_id, entity_type, entity_id, storage_ref, name, mime, size_bytes, access) values ('33333333-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-00000000000a', auth.uid(), 'meeting', '22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a/meeting/33333333-0000-0000-0000-000000000003.pdf', 'notes.pdf', 'application/pdf', 1, 'officers')$q$, 'ok');
select pg_temp.check('organiser attaches to the closed meeting', $q$insert into documents (id, committee_id, owner_id, entity_type, entity_id, storage_ref, name, mime, size_bytes) values ('33333333-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-00000000000a', auth.uid(), 'meeting', '22222222-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a/meeting/33333333-0000-0000-0000-000000000004.pdf', 'closed.pdf', 'application/pdf', 1)$q$, 'ok');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('member (invited to the closed one) sees open and closed-meeting files', $q$select string_agg(name, ',' order by name) from documents where entity_type = 'meeting' and entity_id::text like '22222222-%'$q$, 'rows:agenda.pdf,closed.pdf');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check('uninvited member sees only the open file', $q$select string_agg(name, ',' order by name) from documents where entity_type = 'meeting' and entity_id::text like '22222222-%'$q$, 'rows:agenda.pdf');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c5');
select pg_temp.check('other committee sees no meeting files', $q$select count(*) from documents where entity_type = 'meeting'$q$, 'rows:0');
select pg_temp.reset();
select pg_temp.act('00000000-0000-0000-0000-0000000000c6');
select pg_temp.check('officer sees every meeting file', $q$select count(*) from documents where entity_type = 'meeting' and entity_id in ('22222222-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002')$q$, 'rows:4');
select pg_temp.reset();

\pset format aligned
select n, case when ok then 'PASS' else 'FAIL' end as result, label, detail from results order by n;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from results;
rollback;
