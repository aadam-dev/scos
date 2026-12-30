-- Who is taking part: every rule, its edges, and who may read what. Nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'done'; exception when others then return sqlerrm; end $$;
create temp table w as select c.id accra, (select id from profiles where email = 'kwame.boateng@demo.scos.app') chair, (select id from profiles where platform_role = 'officer' and membership_status = 'active' limit 1) off,
  (select id from profiles where committee_id = c.id and full_name = 'Abdul Karim') p, (select id from profiles where committee_id = c.id and full_name = 'Omar Owusu') other,
  (select p2.committee_id from profiles p2 where p2.full_name = 'Halima Osei') elsewhere, (select p2.id from profiles p2 where p2.full_name = 'Halima Osei') stranger from committees c where c.slug like 'accra%' limit 1;
create temp table m as select id, row_number() over (order by scheduled_at desc) n, scheduled_at::date d from meetings, w where committee_id = accra and status = 'completed';
grant all on t, w, m to authenticated; grant all on sequence t_n_seq to authenticated;
-- One person, set up from nothing: marks is newest first, p present, a absent, e excused, - no mark.
create function pg_temp.st(marks text, served int default null, joined int default 300) returns text language plpgsql security definer as $$ declare v uuid := (select p from w); a uuid; begin
  delete from attendance where member_id = v; delete from activity_participants where member_id = v;
  update profiles set joined_date = current_date - joined where id = v;
  insert into attendance (meeting_id, member_id, status, marked_via) select m.id, v, (case substr(marks, m.n::int, 1) when 'p' then 'present' when 'a' then 'absent' else 'excused' end)::attendance_status, 'code' from m where substr(marks, m.n::int, 1) in ('p','a','e');
  if served is not null then
    select id into a from activities where committee_id = (select accra from w) limit 1;
    update activities set date = current_date - served where id = a;
    insert into activity_participants (activity_id, member_id, claimed_minutes, approved_minutes) values (a, v, 60, 0) on conflict do nothing;
  end if;
  return (select status from member_standing((select accra from w), v)); end $$;
alter table attendance disable trigger user; alter table activities disable trigger user; alter table activity_participants disable trigger user; alter table profiles disable trigger user;
insert into t(name,ok) values
 ('came to every meeting', pg_temp.st('pppp') = 'taking_part'),
 ('one miss is nothing', pg_temp.st('appp') = 'taking_part'),
 ('two in a row is slipping', pg_temp.st('aapppp', 2) = 'slipping'),
 ('three in a row with recent service is only slipping', pg_temp.st('aaap', 45) = 'slipping'),
 ('three in a row and no service for 46 days has fallen away', pg_temp.st('aaap', 46) = 'fallen'),
 ('so has someone who never came or served', pg_temp.st('aaa') = 'fallen'),
 ('an excused absence is skipped, not missed', pg_temp.st('aeppp') = 'taking_part'),
 ('and does not hide the misses around it', pg_temp.st('aeapppp') = 'slipping'),
 ('below 60% is slipping without two in a row', pg_temp.st('apapa') = 'slipping'),
 ('but not before three have counted', pg_temp.st('ap') = 'taking_part'),
 ('joined 29 days ago is new', pg_temp.st('aaa', null, 29) = 'new'),
 ('30 days ago is judged', pg_temp.st('aaa', null, 30) <> 'new'),
 ('no meetings and no service is not judged', pg_temp.st('') = 'unknown'),
 ('no meetings but recent service is taking part', pg_temp.st('', 5) = 'taking_part');
select pg_temp.st('aaa') \g /dev/null
set local role authenticated;
select pg_temp.be(p) from w \g /dev/null
insert into t(name,ok) select 'a member sees their own', (select status = 'fallen' from my_standing());
insert into t(name,ok) select 'but nobody else''s', (select count(*) = 0 from people_standing((select accra from w)));
insert into t(name,ok) select 'not even as a number', (select count(*) = 0 from standing_counts());
insert into t(name,ok) select 'or through the rules themselves', pg_temp.try('select * from member_standing()') like '%permission denied%';
insert into t(name,ok) select 'or the tables', pg_temp.try('select * from member_away') like '%permission denied%' and pg_temp.try('select * from member_contacts') like '%permission denied%';
insert into t(name,ok) select 'a member can''t mark someone else away', pg_temp.try(format('select set_away(%L, current_date + 5)', other)) like 'Only the member%' from w;
insert into t(name,ok) select 'or note a call', pg_temp.try(format('select note_contact(%L)', other)) like 'Only the chair%' from w;
insert into t(name,ok) select 'or be away for a year', pg_temp.try(format('select set_away(%L, current_date + 365)', p)) like 'Choose a day%' from w;
insert into t(name,ok) select 'a member says they are away', pg_temp.try(format('select set_away(%L, current_date + 5, %L)', p, 'My private reason')) = 'done' from w;
insert into t(name,ok) select 'and is no longer judged', (select status = 'away' and away_reason = 'My private reason' from my_standing());
select pg_temp.be(chair) from w \g /dev/null
insert into t(name,ok) select 'the chair can read why', (select away_reason = 'My private reason' from people_standing((select accra from w)) where profile_id = (select p from w));
insert into t(name,ok) select 'the chair notes a call', pg_temp.try(format('select note_contact(%L, %L)', other, 'Private note')) = 'done' from w;
insert into t(name,ok) select 'and reads it back', (select contact_note = 'Private note' and contacted_by is not null from people_standing((select accra from w)) where profile_id = (select other from w));
insert into t(name,ok) select 'but not about themselves', pg_temp.try(format('select note_contact(%L)', chair)) like 'Ask someone else%' from w;
insert into t(name,ok) select 'a chair sees no other committee', (select count(*) = 0 from people_standing((select elsewhere from w))) and (select count(*) = 1 from standing_counts());
insert into t(name,ok) select 'and can''t mark its members away', pg_temp.try(format('select set_away(%L, current_date + 5)', stranger)) like 'Only the member%' from w;
select pg_temp.be(off) from w \g /dev/null
insert into t(name,ok) select 'an officer sees who, in any committee', (select count(*) > 0 from people_standing((select elsewhere from w)));
insert into t(name,ok) select 'but never the reason or the note', (select bool_and(away_reason is null and contact_note is null) and bool_or(contacted_at is not null) from people_standing((select accra from w)));
insert into t(name,ok) select 'and a count for every committee', (select count(*) > 5 from standing_counts());
insert into t(name,ok) select 'an officer doesn''t mark anyone away', pg_temp.try(format('select set_away(%L, current_date + 5)', p)) like 'Only the member%' from w;
reset role;
insert into t(name,ok) select 'the history says until when, not why', (select meta ? 'until' and meta::text not like '%private%' and meta::text not like '%Private%' from audit_log where action = 'part.away' order by created_at desc limit 1);
set local role authenticated; select pg_temp.be(p) from w \g /dev/null
insert into t(name,ok) select 'they say they are back', pg_temp.try(format('select set_away(%L, null)', p)) = 'done' from w;
insert into t(name,ok) select 'and are judged again at once', (select status = 'fallen' from my_standing());
reset role;
insert into member_away (profile_id, committee_id, from_on, until_on) select p, accra, (select min(d) from m where n <= 3), current_date - 1 from w;
insert into t(name,ok) select 'meetings missed while away never count, even later', (select status <> 'fallen' and missed_in_a_row = 0 from member_standing((select accra from w), (select p from w)));
insert into t(name,ok) select 'a visitor can call none of it', not has_function_privilege('anon', 'people_standing(uuid)', 'execute') and not has_function_privilege('anon', 'standing_counts()', 'execute') and not has_function_privilege('anon', 'my_standing()', 'execute') and not has_function_privilege('anon', 'member_standing(uuid,uuid)', 'execute') and not has_function_privilege('anon', 'set_away(uuid,date,text)', 'execute');
select case when ok then 'ok  ' else 'FAIL' end, name from t order by n;
rollback;
