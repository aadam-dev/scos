-- Nobody marks their own hours as reviewed by IOU. Run on the demo database; nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.mark(log uuid) returns text language plpgsql as $$ declare n int; begin
  update activities set lifecycle_status = 'iou_reviewed' where id = log; get diagnostics n = row_count; return n::text;
  exception when others then return sqlerrm; end $$;
create temp table w as select ch.committee_id k, ch.id chair,
    (select id from profiles where committee_id = ch.committee_id and role = 'secretary' and membership_status = 'active' limit 1) sec,
    (select id from profiles where committee_id = ch.committee_id and role = 'member' and membership_status = 'active' and platform_role = 'member' limit 1) mem,
    gen_random_uuid() of_chair, gen_random_uuid() of_sec, gen_random_uuid() of_mem, gen_random_uuid() shared
  from profiles ch where ch.email = 'kwame.boateng@demo.scos.app';
insert into activities (id, title, date, category, description, duration_minutes, location, participation_type, committee_id, created_by, lifecycle_status)
  select x.id, 'Test log', current_date, 'Office work', 'A made-up log.', 60, 'Hall', 'on_ground', k, x.who, 'submitted_to_iou' from w, lateral (values (of_chair, chair), (of_sec, sec), (of_mem, mem), (shared, mem)) x(id, who);
insert into activity_participants (activity_id, member_id, submitted_minutes, claimed_minutes, approved_minutes)
  select x.id, x.who, 60, 60, 0 from w, lateral (values (of_chair, chair), (of_sec, sec), (of_mem, mem), (shared, mem), (shared, chair)) x(id, who);
grant all on t, w to authenticated; grant all on sequence t_n_seq to authenticated;
set local role authenticated;
select pg_temp.be(chair) from w \g /dev/null
insert into t(name,ok) select 'a chair cannot mark their own log', pg_temp.mark(of_chair) like 'You can''t mark your own hours%' from w;
insert into t(name,ok) select 'nor a shared log with their hours on it', pg_temp.mark(shared) like 'You can''t mark your own hours%' from w;
create function pg_temp.leave(log uuid, who uuid) returns text language plpgsql as $$ begin delete from activity_participants where activity_id = log and member_id = who; return 'left'; exception when others then return sqlerrm; end $$;
insert into t(name,ok) select 'nor take their hours off it to get round this', pg_temp.leave(shared, chair) like 'This log is with IOU%' from w;
insert into t(name,ok) select 'a chair marks a member''s log', pg_temp.mark(of_mem) = '1' from w;
insert into t(name,ok) select 'a chair marks the secretary''s log', pg_temp.mark(of_sec) = '1' from w;
update activities set lifecycle_status = 'submitted_to_iou' where id = (select of_sec from w);
insert into t(name,ok) select 'and can put it back', (select lifecycle_status = 'submitted_to_iou' from activities where id = of_sec) from w;
select pg_temp.be(sec) from w \g /dev/null
insert into t(name,ok) select 'a secretary cannot mark their own log', pg_temp.mark(of_sec) like 'You can''t mark your own hours%' from w;
insert into t(name,ok) select 'a secretary marks the chair''s log', pg_temp.mark(of_chair) = '1' from w;
select case when ok then 'ok  ' else 'FAIL' end, name from t order by n;
rollback;
