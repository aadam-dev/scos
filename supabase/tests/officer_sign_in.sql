-- Someone on the officers' list becomes one when they sign in, and nobody else does. Nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'done'; exception when others then return sqlerrm; end $$;
create function pg_temp.signs_in(mail text, sure boolean) returns uuid language plpgsql security definer as $$ declare v uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data) values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', mail, case when sure then now() end, '{"full_name":"Test Person"}');
  return v; end $$;
create function pg_temp.officer(who uuid) returns boolean language sql security definer as $$ select platform_role = 'officer' and membership_status = 'active' and committee_id = (select id from committees where slug = 'sc-office') from profiles where id = who $$;
create temp table w as select (select id from profiles where email = 'kwame.boateng@demo.scos.app') chair, (select id from profiles where platform_role = 'officer' limit 1) off, null::uuid a, null::uuid b;
grant all on t, w to authenticated; grant all on sequence t_n_seq to authenticated;
set local role authenticated;
select pg_temp.be(chair) from w \g /dev/null
insert into t(name,ok) select 'a chair can''t name an officer', pg_temp.try($$select name_officer('x1@test.example')$$) like 'Only SC Officers%';
insert into t(name,ok) select 'or write to the list directly', pg_temp.try($$insert into officer_invites(email) values ('x1@test.example')$$) like '%permission denied%';
insert into t(name,ok) select 'or see it', (select count(*) = 0 from officer_invites);
insert into t(name,ok) select 'or claim a place for themselves', pg_temp.try($$select claim_officer_place(auth.uid())$$) like '%permission denied%';
select pg_temp.be(off) from w \g /dev/null
insert into t(name,ok) select 'an officer names someone, in any letter case', name_officer(' New.Officer@Test.example ') = 'listed';
insert into t(name,ok) select 'but not twice', pg_temp.try($$select name_officer('new.officer@test.example')$$) like '%already on the list%';
insert into t(name,ok) select 'not an existing officer', pg_temp.try(format('select name_officer(%L)', (select email from profiles where id = w.off))) like '%already an SC Officer%' from w;
insert into t(name,ok) select 'and not somebody''s chair', pg_temp.try($$select name_officer('kwame.boateng@demo.scos.app')$$) like '%account with a committee%';
insert into t(name,ok) select 'an officer can''t mark an invitation as used', pg_temp.try($$update officer_invites set accepted_at = null$$) like '%permission denied%';
insert into t(name,ok) select 'an address that only looks alike gets nothing', not pg_temp.officer(pg_temp.signs_in('new.officer@test.example.com', true));
update w set a = pg_temp.signs_in('new.officer@test.example', false);
insert into t(name,ok) select 'an unconfirmed address gets nothing', not coalesce(pg_temp.officer(a), false) from w;
reset role;
update auth.users set email_confirmed_at = now() where id = (select a from w);
insert into t(name,ok) select 'and becomes an officer once confirmed', pg_temp.officer(a) from w;
insert into t(name,ok) select 'which is in the audit trail', exists (select 1 from audit_log where entity_type = 'profiles' and entity_id = w.a and meta -> 'changes' ? 'platform_role') from w;
insert into t(name,ok) select 'and uses up the invitation', (select accepted_at is not null from officer_invites where email = 'new.officer@test.example');
update w set b = pg_temp.signs_in('waiting@test.example', true);
insert into t(name,ok) select 'an ordinary person still waits', (select membership_status = 'pending_review' and platform_role = 'member' from profiles where id = w.b) from w;
set local role authenticated; select pg_temp.be(off) from w \g /dev/null
insert into t(name,ok) select 'and joins at once when named later', name_officer('waiting@test.example') = 'joined';
insert into t(name,ok) select 'which makes them an officer', pg_temp.officer(b) from w;
insert into t(name,ok) select 'the SC Office is private, inactive and a placeholder', (select not is_active and not is_public and is_placeholder from committees where slug = 'sc-office');
select case when ok then 'ok  ' else 'FAIL' end, name from t order by n;
rollback;
