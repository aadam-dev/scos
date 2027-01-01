-- Practice committees stay apart from live ones. Every row must read "ok".
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/sandbox.sql
\set ON_ERROR_STOP on
begin;

create temp table t (name text, ok boolean);
grant insert, select on t to authenticated;
create function pg_temp.note(p_name text, p_ok boolean) returns void language sql security definer as $$
  insert into t values (p_name, p_ok)
$$;
grant execute on function pg_temp.note(text, boolean) to authenticated;

do $$
declare
  v_user uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_live uuid;
  v_officer uuid;
begin
  select id into v_live from public.committees where not is_sandbox and is_active order by slug limit 1;
  select id into v_officer from public.profiles where platform_role = 'officer' and membership_status = 'active' and sandbox_view is null limit 1;

  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change, email_change_token_new)
  values
    (v_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sandbox.test@example.com', '', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Sandbox Test"}', '', '', '', ''),
    (v_other, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sandbox.other@example.com', '', now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"full_name":"Sandbox Other"}', '', '', '', '');

  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.enter_sandbox();
  perform pg_temp.note('unknown visitor can open a practice committee', (select membership_status = 'active' and sandbox_view = 'member' and platform_role = 'member' from public.profiles where id = v_user));
  perform pg_temp.note('practice member cannot read live contacts', not exists (select 1 from public.committee_contacts c join public.committees k on k.id = c.committee_id where not k.is_sandbox));
  perform pg_temp.note('practice member cannot read live profiles', v_live is null or not exists (select 1 from public.profiles where committee_id = v_live));

  perform pg_temp.note('practice member has hours on the logbook', exists (select 1 from public.member_semester_stats where member_id = v_user and total_hours > 0));
  perform pg_temp.note('practice member can open their awareness month', exists (select 1 from public.awareness_cycles where sandbox_owner = v_user));

  perform public.switch_sandbox_role('officer');
  perform pg_temp.note('officer view is not a live officer', public.is_sandbox_officer() and not public.is_sc_officer());
  perform pg_temp.note('practice officer months cover the practice committees', exists (select 1 from public.programme_months(null, 6)));
  perform pg_temp.note('practice officer cannot read live contacts', not exists (select 1 from public.committee_contacts c join public.committees k on k.id = c.committee_id where not k.is_sandbox));
  perform pg_temp.note('practice officer cannot read a live roster', not exists (select 1 from public.committee_roster r join public.committees k on k.id = r.committee_id where not k.is_sandbox));
  perform pg_temp.note('practice officer cannot read live profiles', v_live is null or not exists (select 1 from public.profiles where committee_id = v_live));
  perform pg_temp.note('practice standing stays inside the practice committees', not exists (select 1 from public.committee_standing() s join public.committees c on c.id = s.committee_id where not c.is_sandbox));

  perform public.switch_sandbox_role('chair');
  perform pg_temp.note('chair view opens the practice committee', (select role = 'chair' and sandbox_view = 'chair' from public.profiles where id = v_user));
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.enter_sandbox();
  perform pg_temp.note('another visitor cannot read the first practice committee', not exists (
    select 1 from public.committees where is_sandbox and sandbox_owner = v_user
  ));
  perform public.leave_sandbox();
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.leave_sandbox();
  perform pg_temp.note('leaving returns the visitor to waiting', (select membership_status = 'pending_review' and committee_id is null and sandbox_view is null from public.profiles where id = v_user));
  reset role;

  if v_officer is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_officer, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform pg_temp.note('live officer standing ignores practice committees', not exists (
      select 1 from public.committee_standing() s join public.committees c on c.id = s.committee_id where c.is_sandbox
    ));
    reset role;
  end if;
end $$;

select case when ok then 'ok' else 'FAIL' end as result, name from t;
rollback;
