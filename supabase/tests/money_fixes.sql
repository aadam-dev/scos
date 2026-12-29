-- Stale approvals, short payments, taking entries out, Awareness funds. Run on the demo database; nothing is kept.
begin;
create temp table t (n serial, name text, ok boolean);
create function pg_temp.says(q text, words text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm ilike '%' || words || '%'; end $$;
create function pg_temp.be(who uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create temp table w as
  with c as (select id, committee_id from profiles where email='kwame.boateng@demo.scos.app')
  select c.id chair, c.committee_id home,
    (select id from profiles where committee_id=c.committee_id and position='treasurer' and membership_status='active' limit 1) tre,
    (select id from profiles where committee_id=c.committee_id and role='member' and position='none' and membership_status='active' and platform_role<>'officer' limit 1) mem,
    (select id from profiles where platform_role='officer' limit 1) off, gen_random_uuid() entry, null::uuid req, null::timestamptz seen, null::uuid short from c;
grant all on t, w to authenticated; grant all on sequence t_n_seq to authenticated;
insert into funding_pots (half_year, amount) values (half_year(current_date), 100000) on conflict (half_year) do update set amount=100000;
create function pg_temp.plan(cost numeric) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('item','Hall','quantity',1,'unit_cost',cost)) $$;
create function pg_temp.about() returns jsonb language sql as $$ select jsonb_build_object('title','SQL test day','programme_on',current_date,'place','Hall','audience','Students','goal','See that it works','price_currency','USD','rate',1,'own_share',0) $$;
set local role authenticated;
select pg_temp.be(tre) from w \g /dev/null
update w set req = save_funding_request(null, pg_temp.about(), pg_temp.plan(100), null);
reset role; update funding_requests set updated_at = now() - interval '1 hour' where id=(select req from w); update w set seen=(select updated_at from funding_requests where id=w.req);
set local role authenticated;
select pg_temp.be(chair) from w \g /dev/null
select save_funding_request(req, pg_temp.about(), pg_temp.plan(900), seen) from w \g /dev/null
insert into t(name,ok) select 'an old page cannot save over a newer budget', pg_temp.says(format('select save_funding_request(%L, pg_temp.about(), pg_temp.plan(5), %L)', req, seen), 'someone else changed') from w;
insert into t(name,ok) select 'the chair cannot send figures they have not seen', pg_temp.says(format('select send_funding_request(%L, null, %L)', req, seen), 'has changed') from w;
select send_funding_request(req, null, (select updated_at from funding_requests where id=req)) from w \g /dev/null
select pg_temp.be(off) from w \g /dev/null
insert into t(name,ok) select 'an officer on an old page is stopped', pg_temp.says(format('select decide_funding(%L, ''approved'', ''{}'', ''x'', %L)', req, seen), 'has changed') from w;
insert into t(name,ok) select 'lines that were not on the page are never approved', pg_temp.says(format('select decide_funding(%L, ''approved'', %L, ''x'')', req, json_build_object(gen_random_uuid(), 80)), 'has changed') from w;
insert into t(name,ok) select 'the amount on the page is the amount approved', decide_funding(req, 'approved', (select jsonb_object_agg(id, 200) from funding_lines where request_id=req), 'Lower', (select updated_at from funding_requests where id=req)) = 200 from w;
select pg_temp.be(tre) from w \g /dev/null
select funding_received(req, current_date, 120, (select updated_at from funding_requests where id=req)) from w \g /dev/null
insert into t(name,ok) select 'the same arrival cannot be confirmed twice', pg_temp.says(format('select funding_received(%L, current_date, 50)', req), 'not waiting') from w;
insert into t(name,ok) select 'no more can arrive than was approved', pg_temp.says(format('select funding_received(%L, current_date, 81, %L)', req, (select updated_at from funding_requests where id=req)), 'still to come') from w;
select funding_received(req, current_date, 30, (select updated_at from funding_requests where id=req)) from w \g /dev/null
insert into t(name,ok) select 'a second part is added to the first', received_amount=150 from funding_requests where id=(select req from w);
insert into finance_entries (id, committee_id, campaign, entry_type, amount, funding_id, funding_line_id, created_by, created_at) select entry, home, 'Hall', 'out', 130, req, (select id from funding_lines where request_id=req), chair, now() - interval '3 days' from w;
insert into t(name,ok) select 'an entry carries the name of whoever added it', created_by=(select tre from w) from finance_entries where id=(select entry from w);
insert into t(name,ok) select 'no entry in 1999', pg_temp.says(format('insert into finance_entries (committee_id, campaign, entry_type, amount, created_at) values (%L, ''x'', ''out'', 5, ''1999-01-01'')', home), 'check the date') from w;
insert into t(name,ok) select 'no entry in the billions', pg_temp.says(format('insert into finance_entries (committee_id, campaign, entry_type, amount) values (%L, ''x'', ''out'', 10000000000)', home), 'million') from w;
select report_funding(req, 'It went well, thank you.', 40) from w \g /dev/null
insert into t(name,ok) select 'reported spending cannot be taken out', pg_temp.says(format('select remove_finance_entry(%L, ''typo'')', entry), 'report has been sent') from w;
select pg_temp.be(off) from w \g /dev/null
insert into t(name,ok) select 'no more comes back than arrived and was not spent', pg_temp.says(format('select review_funding_report(%L, true, 21)', req), 'at most usd 20.00') from w;
reset role; create temp table g as select funding_given(half_year(current_date)) before; set local role authenticated;
select review_funding_report(req, true, 20) from w \g /dev/null
reset role; insert into t(name,ok) select 'only what was kept still counts against the fund', before - funding_given(half_year(current_date)) = 70 from g; set local role authenticated;
insert into t(name,ok) select 'what went back leaves the ledger', count(*)=1 from finance_entries where funding_id=(select req from w) and entry_type='out' and funding_line_id is null and amount=20;
select pg_temp.be(tre) from w \g /dev/null
insert into finance_entries (id, committee_id, campaign, entry_type, amount) select gen_random_uuid(), home, 'SQL typo', 'out', 4575 from w;
insert into t(name,ok) select 'taking an entry out needs a reason', pg_temp.says(format('select remove_finance_entry(%L, '' '')', (select id from finance_entries where campaign='SQL typo')), 'what was wrong') from w;
select pg_temp.be(mem) from w \g /dev/null
reset role; update w set entry=(select id from finance_entries where campaign='SQL typo'); set local role authenticated;
insert into t(name,ok) select 'a member cannot take an entry out', pg_temp.says(format('select remove_finance_entry(%L, ''x'')', entry), 'keeps the ledger') from w;
insert into t(name,ok) select 'a member cannot touch the Awareness funds', pg_temp.says('select save_awareness_funds(gen_random_uuid(), 1, 1)', 'records the funds');
select pg_temp.be(tre) from w \g /dev/null
select remove_finance_entry(entry, 'Typed a comma') from w \g /dev/null
reset role;
insert into t(name,ok) select 'it is gone, and the history says why', not exists (select 1 from finance_entries where id=entry) and exists (select 1 from audit_log where entity_id=entry and action='finance.removed' and meta->>'reason'='Typed a comma') from w;
update awareness_reports set status='draft' where id=(select id from awareness_reports where committee_id=(select home from w) limit 1);
create temp table ar as select id from awareness_reports where committee_id=(select home from w) and status='draft' limit 1; grant select on ar to authenticated;
set local role authenticated;
select save_awareness_funds(id, 50, 45.5) from ar \g /dev/null
insert into t(name,ok) select 'the treasurer can save the Awareness funds', (funds->>'spent')::numeric=45.5 from awareness_reports where id=(select id from ar);
reset role;
insert into t(name,ok) select 'visitors can call none of them', bool_and(not has_function_privilege('anon', p.oid, 'execute')) and count(*)=7 from pg_proc p where pronamespace='public'::regnamespace and proname in ('decide_funding','send_funding_request','save_funding_request','funding_received','review_funding_report','remove_finance_entry','save_awareness_funds');
select case when ok then 'ok  ' else 'FAIL' end, name from t order by n;
rollback;
