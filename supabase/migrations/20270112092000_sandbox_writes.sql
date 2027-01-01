-- Practice setup changes roles and positions. The usual guard sees the visitor's
-- sign-in, so these functions mark the change as theirs to make.

create or replace function public.prevent_platform_privilege_escalation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_sc_officer() or current_setting('scos.sandbox', true) = 'on' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.platform_role <> 'member' then
      raise exception 'Only SC officers can grant the officer platform role.';
    end if;
    if new."position" <> 'none' and not public.is_committee_admin() then
      raise exception 'Only committee admins or SC officers can assign committee positions.';
    end if;
  else
    if new.platform_role <> old.platform_role then
      raise exception 'Only SC officers can change the platform role.';
    end if;
    if new."position" <> old."position" and not public.is_committee_admin() then
      raise exception 'Only committee admins or SC officers can change committee positions.';
    end if;
  end if;

  return new;
end $$;

create or replace function public.sandbox_person(p_owner uuid, p_slot text, p_name text, p_committee uuid, p_role public.committee_role, p_position public.committee_position)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid(); v_email text := 'practice.' || replace(p_owner::text, '-', '') || '.' || p_slot || '@sandbox.scos.invalid';
begin
  perform set_config('scos.sandbox', 'on', true);
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change, email_change_token_new)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v_email, '', now(), now(), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_name), '', '', '', '');
  insert into public.profiles (id, email, full_name, committee_id, role, position, platform_role, membership_status, joined_date, orientation_completed_at, details_confirmed_at, role_read)
  values (v_id, v_email, p_name, p_committee, p_role, p_position, 'member', 'active', current_date - 80, now(), now(), 'member')
  on conflict (id) do update set committee_id = excluded.committee_id, role = excluded.role, position = excluded.position, membership_status = 'active', full_name = excluded.full_name;
  return v_id;
end $$;

create or replace function public.enter_sandbox()
returns text language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  v_tag text;
  v_home uuid;
  v_other uuid;
  v_chair uuid;
  v_member uuid;
  v_other_chair uuid;
  v_other_member uuid;
begin
  perform set_config('scos.sandbox', 'on', true);
  select * into me from public.profiles where id = auth.uid() for update;
  if me.id is null then raise exception 'Sign in first.'; end if;
  if me.platform_role = 'officer' then raise exception 'SC Officers already have the live desk.'; end if;
  if exists (select 1 from public.committees c where c.id = me.committee_id and c.is_sandbox and c.sandbox_owner = me.id) then
    return 'open';
  end if;
  if me.membership_status <> 'pending_review' or me.committee_id is not null then
    raise exception 'You already belong to a committee.';
  end if;

  v_tag := left(replace(me.id::text, '-', ''), 8);
  insert into public.committees (slug, name, location, chair_name, secretary_name, semester_start, semester_end, is_active, is_public, is_placeholder, is_sandbox, sandbox_owner, city, country, status)
  values
    ('sandbox-' || v_tag || '-accra', 'Practice Accra ' || v_tag, 'Practice', 'Practice Chair', 'Practice Secretary',
      (date_trunc('month', current_date) - interval '2 months')::date, (date_trunc('month', current_date) + interval '3 months')::date,
      false, false, false, true, me.id, 'Accra', 'Ghana', 'active'),
    ('sandbox-' || v_tag || '-lagos', 'Practice Lagos ' || v_tag, 'Practice', 'Practice Chair', 'Practice Secretary',
      (date_trunc('month', current_date) - interval '2 months')::date, (date_trunc('month', current_date) + interval '3 months')::date,
      false, false, false, true, me.id, 'Lagos', 'Nigeria', 'active');
  select id into v_home from public.committees where slug = 'sandbox-' || v_tag || '-accra';
  select id into v_other from public.committees where slug = 'sandbox-' || v_tag || '-lagos';

  v_chair := public.sandbox_person(me.id, 'accra-chair', 'Amina Practice', v_home, 'chair', 'none');
  perform public.sandbox_person(me.id, 'accra-secretary', 'Kwame Practice', v_home, 'secretary', 'none');
  perform public.sandbox_person(me.id, 'accra-treasurer', 'Fatima Practice', v_home, 'member', 'treasurer');
  v_member := public.sandbox_person(me.id, 'accra-member', 'Yusuf Practice', v_home, 'member', 'none');
  v_other_chair := public.sandbox_person(me.id, 'lagos-chair', 'Mariam Practice', v_other, 'chair', 'none');
  perform public.sandbox_person(me.id, 'lagos-secretary', 'Ibrahim Practice', v_other, 'secretary', 'none');
  v_other_member := public.sandbox_person(me.id, 'lagos-member', 'Zainab Practice', v_other, 'member', 'none');

  perform public.seed_sandbox_records(me.id, v_home, v_chair, v_member);
  perform public.seed_sandbox_records(me.id, v_other, v_other_chair, v_other_member);

  update public.profiles set
    committee_id = v_home, membership_status = 'active', role = 'member', "position" = 'none',
    sandbox_view = 'member', joined_date = coalesce(joined_date, current_date),
    orientation_completed_at = coalesce(orientation_completed_at, now()),
    details_confirmed_at = coalesce(details_confirmed_at, now()),
    role_read = 'member', platform_role = 'member'
  where id = me.id;
  return 'opened';
end $$;

create or replace function public.switch_sandbox_role(p_view text)
returns text language plpgsql security definer set search_path = public as $$
declare me public.profiles; v_home uuid;
begin
  perform set_config('scos.sandbox', 'on', true);
  if p_view not in ('member', 'chair', 'secretary', 'treasurer', 'officer') then raise exception 'Choose a practice role.'; end if;
  select * into me from public.profiles where id = auth.uid() for update;
  select c.id into v_home from public.committees c where c.is_sandbox and c.sandbox_owner = me.id and c.slug like '%-accra';
  if me.id is null or v_home is null then raise exception 'Open the practice committee first.'; end if;

  update public.profiles set role = 'chair', "position" = 'none'
  where committee_id = v_home and email like 'practice.' || replace(me.id::text, '-', '') || '.accra-chair@sandbox.scos.invalid';
  update public.profiles set role = 'secretary', "position" = 'none'
  where committee_id = v_home and email like 'practice.' || replace(me.id::text, '-', '') || '.accra-secretary@sandbox.scos.invalid';
  update public.profiles set role = 'member', "position" = 'treasurer'
  where committee_id = v_home and email like 'practice.' || replace(me.id::text, '-', '') || '.accra-treasurer@sandbox.scos.invalid';

  if p_view = 'chair' then
    update public.profiles set role = 'member' where committee_id = v_home and role = 'chair' and id <> me.id;
    update public.profiles set committee_id = v_home, role = 'chair', "position" = 'none', sandbox_view = 'chair', role_read = 'chair+member' where id = me.id;
  elsif p_view = 'secretary' then
    update public.profiles set role = 'member' where committee_id = v_home and role = 'secretary' and id <> me.id;
    update public.profiles set committee_id = v_home, role = 'secretary', "position" = 'none', sandbox_view = 'secretary', role_read = 'secretary+member' where id = me.id;
  elsif p_view = 'treasurer' then
    update public.profiles set "position" = 'none' where committee_id = v_home and "position" = 'treasurer' and id <> me.id;
    update public.profiles set committee_id = v_home, role = 'member', "position" = 'treasurer', sandbox_view = 'treasurer', role_read = 'treasurer+member' where id = me.id;
  elsif p_view = 'officer' then
    update public.profiles set committee_id = v_home, role = 'member', "position" = 'none', sandbox_view = 'officer', role_read = 'officer', platform_role = 'member' where id = me.id;
  else
    update public.profiles set committee_id = v_home, role = 'member', "position" = 'none', sandbox_view = 'member', role_read = 'member' where id = me.id;
  end if;
  return p_view;
end $$;

create or replace function public.drop_sandbox_for(p_owner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_ids uuid[];
begin
  perform set_config('scos.sandbox', 'on', true);
  select array_agg(id) into v_ids from public.committees where is_sandbox and sandbox_owner = p_owner;
  update public.profiles set committee_id = null where committee_id = any (coalesce(v_ids, '{}'));
  update public.committees set sandbox_owner = null where id = any (coalesce(v_ids, '{}'));
  delete from public.committees where id = any (coalesce(v_ids, '{}'));
  delete from auth.users where email like 'practice.' || replace(p_owner::text, '-', '') || '.%@sandbox.scos.invalid';
  update public.profiles set
    committee_id = null, membership_status = 'pending_review', role = 'member', "position" = 'none',
    sandbox_view = null
  where id = p_owner and platform_role is distinct from 'officer';
end $$;
