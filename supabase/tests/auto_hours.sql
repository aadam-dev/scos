-- Hours written from registers. Run on the demo database; nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.try(q text) returns text language plpgsql as $$ declare n int; begin execute q; get diagnostics n = row_count; return n::text; exception when others then return sqlerrm; end $$;
create temp table w as select ch.committee_id k, ch.id chair,
    (select id from profiles where committee_id = ch.committee_id and role = 'secretary' and membership_status = 'active' limit 1) sec,
    m[1] ann, m[2] ben, (select id from profiles where committee_id <> ch.committee_id and membership_status = 'active' and platform_role = 'member' limit 1) far,
    (select id from profiles where platform_role = 'officer' and membership_status = 'active' limit 1) officer,
    gen_random_uuid() meet, gen_random_uuid() rep, gen_random_uuid() ev, gen_random_uuid() visit, gen_random_uuid() team
  from profiles ch, lateral (select array_agg(id order by id) m from profiles where committee_id = ch.committee_id and role = 'member' and membership_status = 'active' and platform_role = 'member') x
  where ch.email = 'kwame.boateng@demo.scos.app';
-- A day nobody in the demo has a log on, in no closed semester.
create temp table d as select (current_date - 1) as on_day;
delete from activities where date >= current_date - 2 and committee_id = (select k from w);
create function pg_temp.mins(reg text, src uuid, who uuid) returns int language sql security definer as $$ select p.claimed_minutes from public.activities a join public.activity_participants p on p.activity_id = a.id and p.member_id = a.created_by where a.source_type = reg and a.source_id = src and a.created_by = who $$;
create function pg_temp.logof(p text, src uuid, who uuid) returns uuid language sql security definer as $$ select id from public.activities where source_type = p and source_id = src and created_by = who $$;
insert into meetings (id, committee_id, title, scheduled_at, ends_at, status, opened_at, created_by, timezone)
  select meet, k, 'Hours meeting', now() - interval '3 hours', now() - interval '1 hour', 'open', now() - interval '3 hours', chair, 'UTC' from w;
insert into rep_meetings (id, title, starts_at, opened_at, created_by) select rep, 'Rep hours', now() - interval '80 minutes', now() - interval '80 minutes', officer from w;
insert into rep_attendance (meeting_id, profile_id, committee_id) select rep, ann, k from w;
insert into events (id, committee_id, title, starts_at, status, published, created_by) select ev, k, 'Hours stall', now() - interval '5 hours', 'scheduled', true, chair from w;
grant all on t, w, d to authenticated; grant all on sequence t_n_seq to authenticated;
set local role authenticated;

select pg_temp.be(chair) from w \g /dev/null
insert into attendance (meeting_id, member_id, status, marked_via) select meet, x, st::attendance_status, 'button' from w, lateral (values (ann, 'present'), (ben, 'absent'), (chair, 'present')) v(x, st);
insert into t(name,ok) select 'nothing is written before the meeting closes', pg_temp.mins('meeting', meet, ann) is null from w;
update meetings set closed_at = now() where id = (select meet from w);
insert into t(name,ok) select 'closing gives everyone present the planned two hours', pg_temp.mins('meeting', meet, ann) = 120 and pg_temp.mins('meeting', meet, chair) = 120 from w;
insert into t(name,ok) select 'someone absent gets none', pg_temp.mins('meeting', meet, ben) is null from w;
insert into t(name,ok) select 'the log is their own', (select created_by = ann and category = 'Student Committee work' from activities where id = pg_temp.logof('meeting', meet, ann)) from w;
update attendance set status = 'present', correction_reason = 'Came late' where meeting_id = (select meet from w) and member_id = (select ben from w);
insert into t(name,ok) select 'a corrected register adds the hours', pg_temp.mins('meeting', meet, ben) = 120 from w;
update attendance set status = 'absent', correction_reason = 'Wrong person' where meeting_id = (select meet from w) and member_id = (select ben from w);
insert into t(name,ok) select 'and takes them back', pg_temp.mins('meeting', meet, ben) is null from w;
insert into t(name,ok) select 'the register is the evidence', (select count(*) = 1 from evidenced_logs(array[pg_temp.logof('meeting', meet, ann)])) from w;
insert into t(name,ok) select 'so it can go to IOU without a photo', pg_temp.try(format('update activities set lifecycle_status = ''submitted_to_iou'' where id = %L', pg_temp.logof('meeting', meet, ann))) = '1' from w;
update attendance set status = 'absent', correction_reason = 'Mistake' where meeting_id = (select meet from w) and member_id = (select ann from w);
insert into t(name,ok) select 'hours already with IOU stay as they were', pg_temp.mins('meeting', meet, ann) = 120 from w;

-- Planned for next week, held today: it must still close, and the hours carry today.
reset role;
create temp table e as select gen_random_uuid() id;
grant select on e to authenticated;
insert into meetings (id, committee_id, title, category, status, scheduled_at, ends_at, timezone, provider, visibility, chair_id, created_by, opened_at)
  select e.id, k, 'Held early', 'general', 'open', now() + interval '7 days', now() + interval '7 days 2 hours', 'Africa/Accra', 'link', 'committee', chair, chair, now() - interval '40 minutes' from w, e;
insert into attendance (meeting_id, member_id, status, marked_via) select e.id, ann, 'present', 'button' from w, e;
set local role authenticated;
insert into t(name,ok) select 'a meeting held before its day can be ended', pg_temp.try(format('update meetings set status = ''completed'', closed_at = now() where id = %L', e.id)) = '1' from e;
insert into t(name,ok) select 'and gives the time it took, on that day', pg_temp.mins('meeting', e.id, ann) = 45 and (select date = (now() at time zone 'Africa/Accra')::date from activities where id = pg_temp.logof('meeting', e.id, ann)) from w, e;

insert into t(name,ok) select 'an event register can be saved', pg_temp.try(format('select save_event_register(%L, array[%L, %L]::uuid[], ''Jummah booth'', 10)', ev, ann, ben)) = '1' from w;
insert into t(name,ok) select 'and gives IOU''s hours', pg_temp.mins('event', ev, ann) = 600 and pg_temp.mins('event', ev, ben) = 600 from w;
insert into t(name,ok) select 'saving it twice changes nothing', pg_temp.try(format('select save_event_register(%L, array[%L, %L]::uuid[], ''Jummah booth'', 10)', ev, ann, ben)) = '1' and (select count(*) = 2 from activities where source_id = ev) from w;
select save_event_register(ev, array[ben], 'Flyer drop', 3) from w \g /dev/null
insert into t(name,ok) select 'fewer hours, fewer people', pg_temp.mins('event', ev, ann) is null and pg_temp.mins('event', ev, ben) = 180 from w;
insert into t(name,ok) select 'outreach still needs a photo', (select count(*) = 0 from evidenced_logs(array[pg_temp.logof('event', ev, ben)])) from w;
insert into t(name,ok) select 'nobody from elsewhere can be marked', pg_temp.try(format('select save_event_register(%L, array[%L]::uuid[], ''Flyer drop'', 3)', ev, far)) like 'Only active members%' from w;
insert into t(name,ok) select 'the chair cannot stretch register hours', pg_temp.try(format('update activities set duration_minutes = 900 where id = %L', pg_temp.logof('event', ev, ben))) like 'These hours come from the register%' from w;

select pg_temp.be(ben) from w \g /dev/null
insert into t(name,ok) select 'a member cannot call the filler', pg_temp.try(format('select fill_hours(''event'', %L)', ev)) like 'permission denied%' from w;
insert into t(name,ok) select 'nor claim a register in a log of their own', pg_temp.try(format('insert into activities (title, date, category, description, duration_minutes, location, participation_type, committee_id, created_by, status, source_type, source_id) values (''Fake'', current_date, ''x'', ''A made-up log.'', 600, ''Hall'', ''on_ground'', %L, %L, ''pending'', ''meeting'', %L)', k, ben, meet)) like 'Hours from a register are added by SCOS%' from w;
insert into t(name,ok) select 'nor save an event register', pg_temp.try(format('select save_event_register(%L, array[%L]::uuid[], ''Jummah booth'', 10)', ev, ben)) like 'Only the people running%' from w;
insert into t(name,ok) select 'they can remove hours that are not theirs', pg_temp.try(format('delete from activities where id = %L', pg_temp.logof('event', ev, ben))) = '1' from w;
select pg_temp.be(chair) from w \g /dev/null
select save_event_register(ev, array[ben, ann], 'Flyer drop', 3) from w \g /dev/null
insert into t(name,ok) select 'and they stay removed', pg_temp.mins('event', ev, ben) is null and pg_temp.mins('event', ev, ann) = 180 from w;

select pg_temp.be(ann) from w \g /dev/null
insert into outreach_visits (id, committee_id, title, kind, visited_on, created_by, service_kind, minutes) select visit, k, 'Hours visit', 'school', on_day, ann, 'Presentation about IOU', 900 from w, d;
insert into t(name,ok) select 'whoever recorded a visit says who was there', pg_temp.try(format('select set_who_was_there(''visit'', %L, array[%L, %L]::uuid[])', visit, ann, ben)) = '1' from w;
insert into t(name,ok) select 'and each person gets the hours', pg_temp.mins('visit', visit, ann) = 900 and pg_temp.mins('visit', visit, ben) = 900 from w;
insert into activities (id, title, date, category, description, duration_minutes, location, participation_type, committee_id, created_by, status) select team, 'Team stall', on_day, 'Booth at a fair or conference', 'We ran the stall together.', 600, 'Hall', 'on_ground', k, ann, 'pending' from w, d;
insert into activity_participants (activity_id, member_id, submitted_minutes, claimed_minutes, approved_minutes) select team, ann, 600, 600, 0 from w;
select set_who_was_there('activity', team, array[ann, ben]) from w \g /dev/null
insert into t(name,ok) select 'a team log reaches the others, and the author once', pg_temp.mins('activity', team, ben) = 600 and pg_temp.mins('activity', team, ann) is null from w;
select pg_temp.be(ben) from w \g /dev/null
insert into t(name,ok) select 'someone else cannot change that list', pg_temp.try(format('select set_who_was_there(''activity'', %L, array[]::uuid[])', team)) like 'Only whoever wrote this%' from w;
select pg_temp.be(far) from w \g /dev/null
insert into t(name,ok) select 'nor another committee', pg_temp.try(format('select set_who_was_there(''visit'', %L, array[%L]::uuid[])', visit, far)) like 'That record is not in your committee%' from w;
insert into t(name,ok) select 'which cannot read who was there either', (select count(*) = 0 from service_people where source_id in (visit, team)) from w;
select pg_temp.be(ann) from w \g /dev/null
delete from activities where id = (select team from w);
insert into t(name,ok) select 'removing the team log removes the copies', pg_temp.logof('activity', team, ben) is null from w;

select pg_temp.be(officer) from w \g /dev/null
select move_rep_meeting(rep, 'close') from w \g /dev/null
insert into t(name,ok) select 'an All Rep meeting gives the time it took', pg_temp.mins('rep_meeting', rep, ann) = 90 from w;
reset role;
insert into t(name,ok) select 'no register can leave an officer hours', not exists (select 1 from activities a join profiles p on p.id = a.created_by where a.source_type is not null and p.platform_role = 'officer');
select case when ok then 'ok  ' else 'FAIL' end, name from t order by n;
rollback;
