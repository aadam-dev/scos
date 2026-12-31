-- Who may email the people on a member list, and that nobody is written to twice. Nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'done'; exception when others then return sqlerrm; end $$;
create temp table w as select c.id accra, (select id from profiles where email = 'kwame.boateng@demo.scos.app') chair, (select id from profiles where email = 'amina.mensah@demo.scos.app') member,
  (select id from profiles where platform_role = 'officer' and membership_status = 'active' limit 1) off, (select id from committees where id <> c.id limit 1) other from committees c where c.slug like 'accra%' limit 1;
create temp table p (k text, id uuid);
with a as (insert into committee_roster (committee_id, email, full_name, suggested_role, "position") select accra, 'one@example.org', 'One', 'member', 'treasurer' from w returning id) insert into p select 'one', id from a;
with a as (insert into committee_roster (committee_id, full_name) select accra, 'Nameonly' from w returning id) insert into p select 'none', id from a;
with a as (insert into committee_roster (committee_id, email, full_name) select other, 'far@example.org', 'Far' from w returning id) insert into p select 'far', id from a;
grant all on t, w, p to authenticated, anon; grant all on sequence t_n_seq to authenticated, anon;
set local role authenticated;
select pg_temp.be((select member from w));
insert into t(name,ok) select 'a member cannot invite', pg_temp.try('select * from invite_places((select array_agg(id) from p))') like 'Only the chair%';
select pg_temp.be((select chair from w));
create temp table sent as select * from invite_places((select array_agg(id) from p));
insert into t(name,ok) values
 ('the chair writes to their own person', (select count(*) = 1 and min(email) = 'one@example.org' from sent)),
 ('with the position that is waiting', (select "position" = 'treasurer' from sent)),
 ('nobody without an email, and nobody elsewhere', not exists (select 1 from sent s join p on p.id = s.id where p.k <> 'one')),
 ('not twice in a day', (select count(*) = 0 from invite_places((select array_agg(id) from p)))),
 ('an empty list is refused', pg_temp.try('select * from invite_places(''{}'')') like 'Invite between%'),
 ('who and when is kept', (select emailed_at is not null and emailed_by = (select chair from w) from committee_roster where id = (select id from p where k = 'one')));
insert into t(name,ok) select 'a new address has not been invited', pg_temp.try(format('select save_member_place(%L,%L,%L,%L,%L)', (select id from p where k='one'), 'One', 'new@example.org', 'member', 'treasurer')) = 'done';
insert into t(name,ok) select 'so nothing says it was emailed', (select emailed_at is null and emailed_by is null from committee_roster where id = (select id from p where k = 'one'));
insert into t(name,ok) values ('so they can be written to again', (select count(*) = 1 from invite_places(array[(select id from p where k='one')])));
insert into t(name,ok) values
 ('a chair cannot see another committee''s list', not exists (select 1 from committee_roster where id = (select id from p where k='far'))),
 ('or change it', pg_temp.try(format('select save_member_place(null,%L,%L,%L,%L,%L)', 'X', 'x@example.org', 'member', 'none', (select other from w))) like 'Only the chair%'),
 ('or take someone off it', pg_temp.try(format('select withdraw_member_place(%L)', (select id from p where k='far'))) like 'That person%');
select pg_temp.be((select off from w));
insert into t(name,ok) values
 ('an officer sees every list', (select count(*) = 3 from committee_roster where id in (select id from p))),
 ('can add someone to any committee', pg_temp.try(format('select save_member_place(null,%L,%L,%L,%L,%L)', 'First Chair', 'chair@example.org', 'chair', 'none', (select other from w))) = 'done'),
 ('and can invite them', (select count(*) = 1 and min(email) = 'far@example.org' from invite_places(array[(select id from p where k='far')])));
select pg_temp.be((select member from w));
insert into t(name,ok) values ('a member sees no list', not exists (select 1 from committee_roster)), ('and cannot add to one', pg_temp.try('select save_member_place(null,''X'',''z@example.org'',''member'',''none'')') like 'Only the chair%');
reset role; set local role anon;
insert into t(name,ok) select 'a visitor cannot call it', pg_temp.try('select * from invite_places((select array_agg(id) from p))') like 'permission denied%';
reset role;
insert into t(name,ok) values ('nobody is told before they join', not exists (select 1 from notifications where type = 'membership.joined'));
update committee_roster set status = 'claimed', claimed_by = (select member from w) where id in (select id from p where k in ('one','far'));
insert into t(name,ok) values
 ('the chair is told who joined', (select count(*) = 1 from notifications where type = 'membership.joined' and recipient_id = (select chair from w) and title = 'One has joined SCOS')),
 ('the officer who invited them is told', (select count(*) = 1 from notifications where type = 'membership.joined' and recipient_id = (select off from w) and title = 'Far has joined SCOS')),
 ('and members are not', not exists (select 1 from notifications n join profiles r on r.id = n.recipient_id where n.type = 'membership.joined' and r.role = 'member' and r.platform_role is distinct from 'officer'));
select case when ok then 'ok  |' else 'FAIL|' end || name from t order by n;
rollback;
