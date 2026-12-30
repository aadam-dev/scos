-- Deciding after a question, All Rep meetings, deadlines. Run on the demo database; nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.says(q text, words text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm ilike '%' || words || '%'; end $$;
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create temp table w as select (select id from profiles where platform_role='officer' limit 1) off, (select id from profiles where email='kwame.boateng@demo.scos.app') chair,
  (select id from funding_requests where status='question' limit 1) asked, null::uuid meeting,
  (select r.id from awareness_reports r where status='draft' limit 1) report;
grant all on t, w to authenticated; grant all on sequence t_n_seq to authenticated;
insert into t(name,ok) select 'the made-up records exist', asked is not null and report is not null from w;
set local role authenticated;
select pg_temp.be(off) from w \g /dev/null
select decide_funding(asked, 'question', null, 'One more thing: which station?') from w \g /dev/null
insert into t(name,ok) select 'an officer can add to a question', status='question' from funding_requests where id=(select asked from w);
select decide_funding(asked, 'declined', null, 'No answer in time.') from w \g /dev/null
insert into t(name,ok) select 'and decide without the answer', status='declined' from funding_requests where id=(select asked from w);
insert into t(name,ok) values ('no All Rep meeting in the past', pg_temp.says('select plan_rep_meeting(''Test'', now() - interval ''20 days'', '''', '''')', 'still to come'));
update w set meeting = plan_rep_meeting('Test', now() + interval '20 days', '', '');
insert into t(name,ok) select 'a new time is reported', change_rep_meeting(meeting, 'Test 2', now() + interval '21 days', '', '', (select starts_at from rep_meetings where id = meeting)) from w;
insert into t(name,ok) select 'a new name alone is not', not change_rep_meeting(w.meeting, 'Test 3', m.starts_at, '', '', m.starts_at) from w join rep_meetings m on m.id = w.meeting;
insert into t(name,ok) select 'an old page cannot move it back', pg_temp.says(format('select change_rep_meeting(%L, ''Test'', now() + interval ''20 days'', '''', '''', now())', meeting), 'was moved') from w;
insert into t(name,ok) select 'it cannot be moved into the past', pg_temp.says(format('select change_rep_meeting(%L, ''Test'', now() - interval ''2 days'', '''', '''', %L)', meeting, (select starts_at from rep_meetings where id = meeting)), 'still to come') from w;
insert into t(name,ok) select 'a deadline cannot move earlier', pg_temp.says(format('update awareness_reports set deadline_override = now() + interval ''1 minute'' where id=%L', report), 'after the current') from w;
update awareness_reports set deadline_override = now() + interval '200 days' where id=(select report from w);
insert into t(name,ok) select 'it can move later', deadline_override > now() + interval '199 days' from awareness_reports where id=(select report from w);
select pg_temp.be(chair) from w \g /dev/null
insert into t(name,ok) select 'a chair cannot change an All Rep meeting', pg_temp.says(format('select change_rep_meeting(%L, ''X'', now() + interval ''9 days'', '''', '''', now())', meeting), 'only sc officers') from w;
reset role;
insert into t(name,ok) values ('visitors cannot call it', not has_function_privilege('anon','change_rep_meeting(uuid,text,timestamptz,text,text,timestamptz)','execute'));
select case when ok then 'ok  ' else 'FAIL' end, name from t order by n;
rollback;
