-- Handover, stepping down and the member list. Run on the demo database; nothing is kept.
begin;
create temp table t (name text, ok boolean);
create function pg_temp.refused(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create temp table who as
  with c as (select id, committee_id from profiles where email='kwame.boateng@demo.scos.app'),
       s as (select p.id from profiles p, c where p.committee_id=c.committee_id and p.role='secretary' and p.membership_status='active' limit 1),
       m as (select p.id, row_number() over (order by p.id) n from profiles p, c where p.committee_id=c.committee_id and p.role='member' and p.platform_role is distinct from 'officer' and p.membership_status='active')
  select c.id chair, c.committee_id home, s.id sec, (select id from m where n=1) a, (select id from m where n=2) b,
         (select id from profiles where role='member' and membership_status='active' and committee_id <> c.committee_id limit 1) outsider,
         (select email from profiles where role='member' and membership_status='active' and committee_id <> c.committee_id limit 1) taken from c, s;
grant all on t, who to authenticated;
insert into t select 'the made-up people exist', chair is not null and sec is not null and a is not null and b is not null and outsider is not null from who;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', a, 'role','authenticated')::text, true) from who \g /dev/null
insert into t select 'a member cannot hand over', pg_temp.refused(format('select hand_over(''Spring'', %L, %L)', a, b)) from who;
select set_config('request.jwt.claims', json_build_object('sub', sec, 'role','authenticated')::text, true) from who \g /dev/null
insert into t select 'a secretary cannot name the chair', pg_temp.refused(format('select hand_over(''Spring'', %L, null)', a)) from who;
select set_config('request.jwt.claims', json_build_object('sub', chair, 'role','authenticated')::text, true) from who \g /dev/null
insert into t select 'one person cannot be both', pg_temp.refused(format('select hand_over(''Spring'', %L, %L)', a, a)) from who;
insert into t select 'someone from elsewhere is refused', pg_temp.refused(format('select hand_over(''Spring'', %L, null)', outsider)) from who;
insert into t select 'the only chair cannot just step down', pg_temp.refused(format('select set_member_role(%L, ''member'', ''none'', null)', chair)) from who;
insert into t select 'the chair cannot become secretary with nobody taking over', pg_temp.refused(format('select hand_over(''Spring'', null, %L)', chair)) from who;
insert into t select 'an active member elsewhere is not promised a place', pg_temp.refused(format('select save_member_place(null, ''X'', %L, ''member'', ''none'')', taken)) from who;
select hand_over('Spring 2027', a, b) from who \g /dev/null
reset role;
insert into t select 'one new chair, one new secretary', (select array_agg(id) from profiles where committee_id=home and role='chair') = array[a] and (select array_agg(id) from profiles where committee_id=home and role='secretary') = array[b] from who;
insert into t select 'the old team are members', count(*) = 2 from profiles, who where id in (chair, sec) and role='member';
insert into t select 'it is on the audit trail', count(*) = 1 from audit_log, who where action='term.rollover' and committee_id=home and meta->>'term_label'='Spring 2027';
insert into t select 'the directory gives the joining date', count(*) = 1 from information_schema.routines r join information_schema.parameters p using (specific_name) where r.routine_name='committee_directory' and p.parameter_name='joined_date';
insert into t select 'visitors cannot call them', not (has_function_privilege('anon','hand_over(text,uuid,uuid)','execute') or has_function_privilege('anon','committee_directory(uuid)','execute') or has_function_privilege('anon','set_member_role(uuid,committee_role,committee_position,text)','execute'));
select case when ok then 'ok  ' else 'FAIL' end, name from t;
rollback;
