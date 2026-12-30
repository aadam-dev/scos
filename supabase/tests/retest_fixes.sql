-- What the independent retest found. Run on the demo database; nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.says(q text, words text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm ilike '%' || words || '%'; end $$;
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create temp table w as
  select c.id k, ch.id chair, a.id next, b.id sec, (select id from profiles where platform_role = 'officer' limit 1) off,
    (select id from profiles where committee_id = c.id and role = 'secretary' and membership_status = 'active' limit 1) out_sec
  from committees c join lateral (select id from profiles where committee_id = c.id and role = 'chair' and membership_status = 'active' limit 1) ch on true
  join lateral (select id from profiles where committee_id = c.id and role = 'member' and membership_status = 'active' and platform_role = 'member' order by id limit 1) a on true
  join lateral (select id from profiles where committee_id = c.id and role = 'member' and membership_status = 'active' and platform_role = 'member' order by id desc limit 1) b on a.id <> b.id
  where exists (select 1 from activity_participants p join activities x on x.id = p.activity_id where p.member_id = a.id and x.created_by = a.id) limit 1;
with own as (insert into awareness_cycles (title, starts_on, ends_on, deadline) values ('Test month', current_date, current_date + 9, now() + interval '9 days') returning id)
  insert into awareness_reports (cycle_id, committee_id, status) select own.id, k, 'draft' from own, w;
update profiles set position = 'treasurer' where id in (select unnest(array[next, out_sec]) from w);
update profiles set position = 'vice_chair' where id = (select sec from w);
grant all on t, w to authenticated; grant all on sequence t_n_seq to authenticated;
insert into t(name,ok) values ('the made-up people exist', (select count(*) = 1 from w));
set local role authenticated;
select pg_temp.be(chair) from w \g /dev/null
insert into t(name,ok) select 'no ledger entry can be deleted directly', not has_table_privilege('finance_entries', 'delete');
insert into t(name,ok) select 'nobody adds to the audit trail', not has_table_privilege('audit_log', 'insert');
insert into t(name,ok) select 'no less than nothing in the funds', pg_temp.says(format('update awareness_reports set funds = ''{"collected":-5,"spent":0}'' where committee_id = %L and status in (''draft'',''returned'')', k), 'check the amounts') from w;
select hand_over('Next semester', next, sec) from w \g /dev/null
reset role;
insert into t(name,ok) select 'people who hold a position can take over', (select role = 'chair' and position = 'none' from profiles where id = next) and (select role = 'secretary' from profiles where id = sec) and (select role = 'member' from profiles where id = chair) from w;
insert into t(name,ok) select 'whoever steps out keeps another position', (select position = 'treasurer' from profiles where id = (select out_sec from w));
set local role authenticated;
insert into t(name,ok) select 'whoever handed over cannot do it again', pg_temp.says(format('select hand_over(''Again'', %L, null)', chair), 'only the chair') from w;
select pg_temp.be(next) from w \g /dev/null
insert into t(name,ok) select 'the last chair cannot step down', pg_temp.says(format('select set_member_role(%L, ''member'', ''none'')', next), 'no chair') from w;
reset role;
update profiles set committee_id = (select k from w) where id = (select off from w);
set local role authenticated;
insert into t(name,ok) select 'a chair cannot rename an officer', pg_temp.says(format('select correct_member(%L, ''X Y'', ''2026-01-01'')', off), 'officer''s details') from w;
insert into t(name,ok) select 'nor change their role', pg_temp.says(format('select set_member_role(%L, ''secretary'', ''none'')', off), 'officer''s role') from w;
select pg_temp.be(chair) from w \g /dev/null
insert into t(name,ok) select 'members see how many came', not exists (select 1 from attendance a join meetings m on m.id = a.meeting_id where m.committee_id = k and m.visibility = 'committee' and a.status = 'present' and a.meeting_id not in (select meeting_id from meeting_turnout(array(select id from meetings where committee_id = k)))) from w;
select pg_temp.be(off) from w \g /dev/null
select transfer_member(chair, (select id from committees where id <> k limit 1), 'Moved') from w \g /dev/null
select pg_temp.be(chair) from w \g /dev/null
insert into t(name,ok) select 'own logs can still be read after a transfer', (select count(*) from activities where created_by = chair and committee_id = k) = (select count(*) from activity_participants p where p.member_id = chair and exists (select 1 from activities x where x.id = p.activity_id and x.created_by = chair)) from w;
reset role;
insert into t(name,ok) select 'no invitations left from the old committee', not exists (select 1 from meeting_participants p join meetings m on m.id = p.meeting_id where p.profile_id = chair and m.committee_id = k and m.visibility = 'committee' and m.status in ('draft','scheduled') and m.scheduled_at > now()) from w;
insert into t(name,ok) values ('not-a-number is no amount', pg_temp.says('update funding_pots set amount = ''NaN''', 'real_number'));
select case when ok then 'ok  ' else 'FAIL' end, name from t order by n;
rollback;
