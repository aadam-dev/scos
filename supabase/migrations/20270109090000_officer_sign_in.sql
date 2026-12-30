-- Naming an officer used to be only a note. Now the person becomes an SC Officer the first time
-- they sign in with that address, once Google has confirmed it is theirs.

-- Officers look after every committee, so they belong to none. SCOS needs everyone to have a home,
-- and this one is inactive, private and a placeholder, which keeps it out of every list, map and count.
insert into public.committees (slug, name, location, chair_name, secretary_name, semester_start, semester_end, is_active, is_public, is_placeholder)
select 'sc-office', 'SC Office', 'International Open University', 'SC Officers', 'SC Officers',
  coalesce((select mode() within group (order by semester_start) from public.committees where is_active), date '2027-01-01'),
  coalesce((select mode() within group (order by semester_end) from public.committees where is_active), date '2027-06-30'),
  false, false, true
where not exists (select 1 from public.committees where slug = 'sc-office');

-- Returns true when this person was on the officers' list and has joined it.
create or replace function public.claim_officer_place(p_user uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  v_invite uuid;
begin
  select lower(u.email) into v_email from auth.users u where u.id = p_user and u.email_confirmed_at is not null;
  if v_email is null then return false; end if;
  select i.id into v_invite from public.officer_invites i where lower(i.email) = v_email and i.accepted_at is null for update;
  if v_invite is null then return false; end if;

  update public.profiles set
    platform_role = 'officer', role = 'member', "position" = 'none',
    committee_id = (select id from public.committees where slug = 'sc-office'),
    joined_date = coalesce(joined_date, current_date),
    membership_status = 'active', status_reason = null, status_changed_at = now()
  where id = p_user and committee_id is null and membership_status = 'pending_review';
  if not found then return false; end if;

  update public.officer_invites set accepted_at = now() where id = v_invite;
  update public.membership_requests set status = 'rejected', reviewed_at = now() where user_id = p_user and status = 'pending';
  return true;
end $$;
revoke all on function public.claim_officer_place(uuid) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, committee_id, full_name, email, role, membership_status, avatar_url)
  values (
    new.id, null,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(trim(concat_ws(' ', new.raw_user_meta_data ->> 'given_name', new.raw_user_meta_data ->> 'family_name')), ''),
      split_part(new.email, '@', 1), 'New Member'),
    new.email, 'member', 'pending_review', nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  ) on conflict (id) do nothing;
  if not public.claim_officer_place(new.id) then perform public.claim_member_place(new.id); end if;
  return new;
end $$;

create or replace function public.handle_confirmed_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.claim_officer_place(new.id) then perform public.claim_member_place(new.id); end if;
  return new;
end $$;
revoke all on function public.handle_confirmed_user() from public, anon, authenticated;

-- Officers add to the list and take people off it. When someone joined is SCOS's to say, not theirs.
drop policy if exists "officers manage officer invites" on public.officer_invites;
create policy "officers read officer invites" on public.officer_invites for select to authenticated using ((select public.is_sc_officer()));
create policy "officers withdraw officer invites" on public.officer_invites for delete to authenticated using ((select public.is_sc_officer()) and accepted_at is null);
revoke all on public.officer_invites from anon, authenticated;
grant select, delete on public.officer_invites to authenticated;

-- Returns 'listed', or 'joined' when the person had already signed in and was waiting.
create or replace function public.name_officer(p_email text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_user uuid;
  v_status text;
  v_officer boolean;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can name another officer.'; end if;
  if length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email does not look right.'; end if;
  if exists (select 1 from public.officer_invites where lower(email) = v_email and accepted_at is null) then raise exception 'That email is already on the list.'; end if;
  select p.id, p.membership_status::text, p.platform_role = 'officer' into v_user, v_status, v_officer
  from auth.users u join public.profiles p on p.id = u.id where lower(u.email) = v_email limit 1;
  if v_officer and v_status = 'active' then raise exception 'That person is already an SC Officer.'; end if;
  if v_user is not null and v_status <> 'pending_review' then
    raise exception 'That person has an account with a committee. An officer can''t belong to one, so ask them to use another address.';
  end if;
  insert into public.officer_invites (email, invited_by) values (v_email, auth.uid());
  if v_user is not null and public.claim_officer_place(v_user) then return 'joined'; end if;
  return 'listed';
end $$;
revoke all on function public.name_officer(text) from public, anon;
grant execute on function public.name_officer(text) to authenticated;
