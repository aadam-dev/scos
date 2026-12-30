-- IOU's supervisor form, from logbook to approval. Run on the demo database; nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.try(q text) returns text language plpgsql as $$ declare n int; begin execute q; get diagnostics n = row_count; return n::text; exception when others then return sqlerrm; end $$;
create temp table w as select ch.committee_id k, ch.id chair, ch.email chair_mail, m[1] ann, m[2] ben,
    (select id from profiles where committee_id = ch.committee_id and role = 'secretary' and membership_status = 'active' limit 1) sec,
    (select id from profiles where committee_id <> ch.committee_id and membership_status = 'active' and role = 'chair' and platform_role = 'member' limit 1) far,
    (select id from profiles where platform_role = 'officer' and membership_status = 'active' limit 1) officer,
    gen_random_uuid() l1, gen_random_uuid() l2, gen_random_uuid() bare, gen_random_uuid() other, gen_random_uuid() of_chair, null::uuid form, null::uuid away
  from profiles ch, lateral (select array_agg(id order by id) m from profiles where committee_id = ch.committee_id and role = 'member' and membership_status = 'active' and platform_role = 'member') x
  where ch.email = 'kwame.boateng@demo.scos.app';
insert into activities (id, title, date, category, description, duration_minutes, location, participation_type, committee_id, created_by, lifecycle_status)
  select x.id, x.title, current_date - 1, x.kind, 'A made-up log.', x.mins, 'Hall', x.how::activity_participation_type, k, x.who, 'logged' from w,
  lateral (values (l1, 'Booth', 'Jummah booth', 600, 'on_ground', ann), (l2, 'Calls', 'Social media', 45, 'virtual', ann), (bare, 'No proof', 'Flyer drop', 180, 'on_ground', ann), (other, 'Not hers', 'Flyer drop', 180, 'on_ground', ben), (of_chair, 'Chair', 'Flyer drop', 180, 'on_ground', chair)) x(id, title, kind, mins, how, who);
insert into activity_participants (activity_id, member_id, submitted_minutes, claimed_minutes, approved_minutes) select a.id, a.created_by, a.duration_minutes, a.duration_minutes, 0 from activities a, w where a.id in (l1, l2, bare, other, of_chair);
insert into activity_media (activity_id, storage_path, mime_type, uploaded_by) select x.id, 'test/' || x.id, 'image/png', x.who from w, lateral (values (l1, ann), (l2, ann), (other, ben), (of_chair, chair)) x(id, who);
delete from form_details where profile_id = (select officer from w);
grant all on t, w to authenticated, service_role; grant all on sequence t_n_seq to authenticated, service_role;
create temp table c as select '{"student_number":"MA12345","country":"Ghana","city":"Accra","job_description":"Ran the Friday booth and made calls."}'::jsonb d,
  '{"relation":"excellent","learning":"very_good","quality":"good"}'::jsonb g, 'iVBORw0KGgo' || repeat('A', 200) sig, now() + interval '1 second' later;
grant all on c to authenticated, service_role;
create function pg_temp.at() returns timestamptz language sql as $$ select sent_at from service_forms where id = (select form from w) $$;
create function pg_temp.stage(l uuid) returns text language sql security definer as $$ select lifecycle_status::text from public.activities where id = l $$;
set local role authenticated;

select pg_temp.be(ann) from w \g /dev/null
insert into t(name,ok) select 'a log without proof cannot go on a form', pg_temp.try(format('select send_service_form(null, ''committee'', %L, array[%L, %L]::uuid[])', d, l1, bare)) like 'Every log on the form needs%' from w, c;
insert into t(name,ok) select 'nor someone else''s log', pg_temp.try(format('select send_service_form(null, ''committee'', %L, array[%L, %L]::uuid[])', d, l1, other)) like 'Some of those logs%' from w, c;
update w set form = (select send_service_form(null, 'committee', d, array[l1, l2, l1]) from c);
insert into t(name,ok) select 'the form adds up its own hours and dates', (select minutes = 645 and work_type = 'both' and starts_on = current_date - 1 and jsonb_array_length(activities) = 2 from service_forms where id = form) from w;
insert into t(name,ok) select 'its logs are now with the officers', pg_temp.stage(l1) = 'submitted_to_iou' and pg_temp.stage(l2) = 'submitted_to_iou' from w;
insert into t(name,ok) select 'a log can be on one form only', pg_temp.try(format('select send_service_form(null, ''committee'', %L, array[%L]::uuid[])', d, l1)) like 'One of those logs is already%' from w, c;
insert into t(name,ok) select 'a student cannot sign their own form', pg_temp.try(format('select decide_service_form(%L, ''sign'', %L)', form, g)) like 'Only an SC Officer%' from w, c;
insert into t(name,ok) select 'nor write to the table', pg_temp.try(format('update service_forms set minutes = 9000 where id = %L', form)) like 'permission denied%' from w;
insert into t(name,ok) select 'nor read a signature or a link', pg_temp.try('select signature from service_forms') like 'permission denied%' and pg_temp.try('select link_hash from service_forms') like 'permission denied%';
insert into t(name,ok) select 'nor use the server''s functions', pg_temp.try(format('select write_signature(%L, %L, '''', ''X'', ''x@x.x'', %L, null)', form, g, sig)) like 'permission denied%' and pg_temp.try(format('select move_form_logs(%L, ''iou_reviewed'')', form)) like 'permission denied%' and pg_temp.try('select * from check_service_form(''000000000000'')') like 'permission denied%' from w, c;
insert into t(name,ok) select 'nor say IOU approved it early', pg_temp.try(format('select report_service_form(%L, ''accepted'')', form)) like 'This form has moved on%' from w;

select pg_temp.be(chair) from w \g /dev/null
insert into t(name,ok) select 'their chair can see it', (select count(*) = 1 from service_forms where id = form) from w;
insert into t(name,ok) select 'but not move its logs around it', pg_temp.try(format('update activities set lifecycle_status = ''iou_reviewed'' where id = %L', l1)) like 'This log is on a supervisor form%' and pg_temp.try(format('update activities set lifecycle_status = ''logged'' where id = %L', l1)) like 'This log is on a supervisor form%' from w;
select pg_temp.be(far) from w \g /dev/null
insert into t(name,ok) select 'another committee''s chair sees nothing', (select count(*) = 0 from service_forms where id = form) and (select count(*) = 0 from service_form_logs where form_id = form) and pg_temp.try(format('select confirm_service_form(%L)', form)) like 'Only a chair%' from w;
select pg_temp.be(ben) from w \g /dev/null
insert into t(name,ok) select 'nor does another member', (select count(*) = 0 from service_forms where id = form) from w;

select pg_temp.be(officer) from w \g /dev/null
insert into t(name,ok) select 'an officer without a signature cannot sign', pg_temp.try(format('select decide_service_form(%L, ''sign'', %L, null, null, %L)', form, g, pg_temp.at())) like 'Add your signature first%' from w, c;
insert into form_details (profile_id, sign_name, sign_email, signature) select officer, 'Sr Noor', 'noor@example.org', sig from w, c;
insert into t(name,ok) select 'nor without all three grades', pg_temp.try(format('select decide_service_form(%L, ''sign'', ''{"relation":"good"}'', null, null, %L)', form, pg_temp.at())) like 'Give a grade%' from w;
insert into t(name,ok) select 'nor sign a version they have not read', pg_temp.try(format('select decide_service_form(%L, ''sign'', %L, null, null, %L)', form, g, later)) like 'The student changed this form%' from w, c;
insert into t(name,ok) select 'sending back needs a reason', pg_temp.try(format('select decide_service_form(%L, ''return'', null, null, '''', %L)', form, pg_temp.at())) like 'Say what needs changing%' from w;
insert into t(name,ok) select 'and frees the logs', pg_temp.try(format('select decide_service_form(%L, ''return'', null, null, ''Add the city, please'', %L)', form, pg_temp.at())) = '1' and pg_temp.stage(l1) = 'logged' from w;
select pg_temp.be(ann) from w \g /dev/null
insert into t(name,ok) select 'the student changes it and sends it again', pg_temp.try(format('select send_service_form(%L, ''committee'', %L, array[%L]::uuid[])', form, d, l1)) = '1' from w, c;
insert into t(name,ok) select 'and the form holds only what they kept', (select minutes = 600 and status = 'sent' from service_forms where id = form) from w;
insert into t(name,ok) select 'the log they left out is free', pg_temp.stage(l2) = 'logged' from w;
insert into t(name,ok) select 'nobody reads the officer''s saved signature', (select count(*) = 0 from form_details where profile_id = officer) from w;
select pg_temp.be(officer) from w \g /dev/null
insert into t(name,ok) select 'the officer signs', pg_temp.try(format('select decide_service_form(%L, ''sign'', %L, ''Reliable'', null, %L)', form, g, pg_temp.at())) = '1' from w, c;
insert into t(name,ok) select 'and the form carries their name, grades and a code', (select status = 'signed' and code is not null and supervisor_name = 'Sr Noor' and grade_quality = 'good' from service_forms where id = form) from w;
insert into t(name,ok) select 'and not twice', pg_temp.try(format('select decide_service_form(%L, ''sign'', %L, null, null, %L)', form, g, pg_temp.at())) like 'This form is not waiting%' from w, c;
select pg_temp.be(ann) from w \g /dev/null
insert into t(name,ok) select 'a signed form cannot be changed or taken back', pg_temp.try(format('select send_service_form(%L, ''committee'', %L, array[%L]::uuid[])', form, d, l1)) like 'Only a form that was sent back%' and pg_temp.try(format('select report_service_form(%L, ''withdrawn'')', form)) like 'This form has moved on%' from w, c;
insert into t(name,ok) select 'the student uploads it, then says IOU approved', pg_temp.try(format('select report_service_form(%L, ''uploaded'')', form)) = '1' and pg_temp.try(format('select report_service_form(%L, ''accepted'')', form)) = '1' from w;
insert into t(name,ok) select 'which does not count yet', pg_temp.stage(l1) = 'submitted_to_iou' from w;
insert into t(name,ok) select 'and they cannot confirm it', pg_temp.try(format('select confirm_service_form(%L)', form)) like 'Only a chair%' from w;
select pg_temp.be(sec) from w \g /dev/null
insert into t(name,ok) select 'the secretary confirms, and the hours count', pg_temp.try(format('select confirm_service_form(%L)', form)) = '1' and pg_temp.stage(l1) = 'iou_reviewed' from w;

-- A chair's own form: somebody else confirms it.
select pg_temp.be(chair) from w \g /dev/null
update w set form = (select send_service_form(null, 'committee', d, array[of_chair]) from c);
select pg_temp.be(officer) from w \g /dev/null
select decide_service_form(form, 'sign', g, null, null, pg_temp.at()) from w, c \g /dev/null
select pg_temp.be(chair) from w \g /dev/null
select report_service_form(form, 'uploaded'), report_service_form(form, 'accepted') from w \g /dev/null
insert into t(name,ok) select 'a chair cannot confirm their own', pg_temp.try(format('select confirm_service_form(%L)', form)) like 'You can''t confirm your own%' from w;
select pg_temp.be(officer) from w \g /dev/null
insert into t(name,ok) select 'the officer can, if there is no secretary', pg_temp.try(format('select confirm_service_form(%L)', form)) = '1' and pg_temp.stage(of_chair) = 'iou_reviewed' from w;

-- Service somewhere else.
select pg_temp.be(ann) from w \g /dev/null
update c set d = d || '{"organisation":"Hope Orphanage","work_type":"ground","starts_on":"2026-10-01","ends_on":"2026-10-20","minutes":1200,"supervisor_name":"Mr Mensah","supervisor_email":"mensah@example.org"}';
insert into t(name,ok) select 'a student cannot name themselves as supervisor', pg_temp.try(format('select send_service_form(null, ''outside'', %L, ''{}'', %L)', d || jsonb_build_object('supervisor_email', (select upper(email) from profiles where id = ann)), repeat('a', 64))) like 'Your supervisor can''t be you%' from w, c;
insert into t(name,ok) select 'nor a teammate', pg_temp.try(format('select send_service_form(null, ''outside'', %L, ''{}'', %L)', d || jsonb_build_object('supervisor_email', chair_mail), repeat('a', 64))) like 'Your supervisor can''t be you%' from w, c;
insert into t(name,ok) select 'nor leave the supervisor''s email out', pg_temp.try(format('select send_service_form(null, ''outside'', %L, ''{}'', %L)', d || '{"supervisor_email":null}', repeat('a', 64))) like 'Add your supervisor%' from w, c;
update w set away = (select send_service_form(null, 'outside', d, '{}', repeat('a', 64)) from c);
insert into t(name,ok) select 'nor sign through the link function', pg_temp.try(format('select decide_outside_form(%L, ''sign'', %L, '''', ''Mr Mensah'', %L, '''')', repeat('a', 64), g, sig)) like 'permission denied%' from c;
reset role; set local role service_role; select set_config('request.jwt.claims', '', true) \g /dev/null
insert into t(name,ok) select 'a wrong link signs nothing', pg_temp.try(format('select decide_outside_form(%L, ''sign'', %L, '''', ''Mr Mensah'', %L, '''')', repeat('b', 64), g, sig)) like 'This link no longer works%' from c;
insert into t(name,ok) select 'a picture that is not a PNG is refused', pg_temp.try(format('select decide_outside_form(%L, ''sign'', %L, '''', ''Mr Mensah'', ''PHN2Zz48c2NyaXB0Pg'', '''')', repeat('a', 64), g)) like 'Add your signature first%' from c;
insert into t(name,ok) select 'the right link signs once', pg_temp.try(format('select decide_outside_form(%L, ''sign'', %L, '''', ''Mr Mensah'', %L, '''')', repeat('a', 64), g, sig)) = '1' and pg_temp.try(format('select decide_outside_form(%L, ''sign'', %L, '''', ''Mr Mensah'', %L, '''')', repeat('a', 64), g, sig)) like 'This link no longer works%' from c;
reset role;
insert into t(name,ok) select 'its code can be checked', (select count(*) = 1 from check_service_form((select code from service_forms where id = away))) from w;
select case when ok then 'ok  ' else 'FAIL' end, name from t order by n;
rollback;
