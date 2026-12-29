-- Joining, declining, tasks and semester hours. Run on the demo database; nothing is kept.
begin;
create temp table t (name text, ok boolean);
grant all on t to authenticated;
create function pg_temp.refused(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
create temp table who as
  select (select id from profiles where email='kwame.boateng@demo.scos.app') chair,
         (select committee_id from profiles where email='kwame.boateng@demo.scos.app') home,
         (select id from profiles where email='amina.mensah@demo.scos.app') member,
         gen_random_uuid() newcomer, gen_random_uuid() req, gen_random_uuid() task;
grant all on who to authenticated;
insert into t select 'the made-up people exist', chair is not null and member is not null and home is not null from who;
insert into auth.users (id, email, aud, role) select newcomer, 'newcomer@example.test', 'authenticated', 'authenticated' from who;
insert into profiles (id, email, full_name) select newcomer, 'newcomer@example.test', 'New Person' from who on conflict (id) do nothing;
update profiles set membership_status='pending_review', committee_id=null where id=(select newcomer from who);
insert into meetings (committee_id, title, status, scheduled_at, visibility, created_by) select home, 'Later meeting', 'scheduled', now()+interval '9 days', 'committee', chair from who;
insert into planning_items (id, committee_id, title, category, description, status, owner_id, created_by) select task, home, 'Print flyers', 'Task', 'Fifty copies', 'planned', member, chair from who;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role','authenticated')::text, true) from who \g /dev/null
select ask_to_join(home, repeat('I would like to help. ', 3), array['Secretary','Treasurer']) from who \g /dev/null
insert into t select 'a second request is refused', pg_temp.refused(format('select ask_to_join(%L, repeat(''x'',50), array[''a'',''b''])', home)) from who;
update who set req = (select id from membership_requests where user_id = newcomer);
select set_config('request.jwt.claims', json_build_object('sub', member, 'role','authenticated')::text, true) from who \g /dev/null
insert into t select 'a member cannot decline', pg_temp.refused(format('select decide_membership_request(%L, false, ''no'')', req)) from who;
insert into t select 'a member cannot ask to join again', pg_temp.refused(format('select ask_to_join(%L, repeat(''x'',50), array[''a'',''b''])', home)) from who;
select set_config('request.jwt.claims', json_build_object('sub', chair, 'role','authenticated')::text, true) from who \g /dev/null
select decide_membership_request(req, false, 'We are full this term') from who \g /dev/null
insert into t select 'someone else''s task is refused', pg_temp.refused(format('select move_my_task(%L, ''completed'')', task)) from who;
select set_config('request.jwt.claims', json_build_object('sub', newcomer, 'role','authenticated')::text, true) from who \g /dev/null
insert into t select 'the reason reaches them', decision_note = 'We are full this term' from membership_requests, who where id = req;
select ask_to_join(home, repeat('Please look again. ', 3), array['Secretary','Treasurer']) from who \g /dev/null
insert into t select 'they can ask again', status = 'pending' and decision_note is null from membership_requests, who where id = req;
select set_config('request.jwt.claims', json_build_object('sub', chair, 'role','authenticated')::text, true) from who \g /dev/null
select decide_membership_request(req, true) from who \g /dev/null
insert into t select 'invited to the meeting already planned', count(*) = 1 from meeting_participants p join meetings m on m.id = p.meeting_id, who where p.profile_id = newcomer and m.title = 'Later meeting';
select set_config('request.jwt.claims', json_build_object('sub', member, 'role','authenticated')::text, true) from who \g /dev/null
select move_my_task(task, 'completed') from who \g /dev/null
insert into t select 'the owner finishes a task', status = 'completed' from planning_items, who where id = task;
insert into t select 'a task can only be started or done', pg_temp.refused(format('select move_my_task(%L, ''archived'')', task)) from who;
reset role;
insert into t select 'hours sit on the day of service', not exists (select 1 from hours_log h join activities a on a.id = h.source_id where h.source_type='activity' and h.logged_at::date <> a.date);
insert into t select 'visitors cannot call the new functions', not (has_function_privilege('anon','ask_to_join(uuid,text,text[])','execute') or has_function_privilege('anon','move_my_task(uuid,text)','execute') or has_function_privilege('anon','decide_membership_request(uuid,boolean,text)','execute'));
select case when ok then 'ok  ' else 'FAIL' end, name from t;
rollback;
