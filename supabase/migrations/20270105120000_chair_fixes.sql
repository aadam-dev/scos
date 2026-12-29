-- What the chair and secretary test round found: a handover that could leave two
-- secretaries or no chair, a chair who could give up the role with nobody to take
-- it, and new members expected at meetings held before they joined.

create or replace function public.hand_over(p_term text, p_chair uuid, p_secretary uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  home uuid := public.current_user_committee_id();
  term text := left(trim(coalesce(p_term, '')), 80);
  person record;
  next_role text;
begin
  if home is null or not public.is_committee_admin() then raise exception 'Only the chair or secretary can hand the committee over.'; end if;
  if char_length(term) < 3 then raise exception 'Say which semester this is for.'; end if;
  if p_chair is null and p_secretary is null then raise exception 'Name the new chair, the new secretary, or both.'; end if;
  if p_chair = p_secretary then raise exception 'Choose two different people. One person can''t be both chair and secretary.'; end if;
  if p_chair is not null and public.current_user_role()::text <> 'chair' and not public.is_sc_officer() then
    raise exception 'Only the chair or an IOU officer can name the next chair.';
  end if;
  if p_chair is null and exists (select 1 from public.profiles where id = p_secretary and role = 'chair') then
    raise exception 'Name the next chair too, or the committee is left without one.';
  end if;
  perform 1 from public.profiles where committee_id = home for update;
  if (select count(*) from public.profiles where id in (p_chair, p_secretary) and committee_id = home and membership_status = 'active' and platform_role is distinct from 'officer')
     <> (p_chair is not null)::int + (p_secretary is not null)::int then
    raise exception 'Choose active members of this committee.';
  end if;

  for person in
    select id, role::text as role, "position"::text as pos from public.profiles
    where committee_id = home and (id in (p_chair, p_secretary)
      or (p_chair is not null and role = 'chair') or (p_secretary is not null and role = 'secretary'))
  loop
    next_role := case when person.id = p_chair then 'chair' when person.id = p_secretary then 'secretary' else 'member' end;
    continue when next_role = person.role;
    update public.profiles set role = next_role::public.committee_role, "position" = 'none' where id = person.id;
    insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, from_position, to_position, reason, actor_id)
    values (person.id, home, 'role_changed', person.role, next_role, person.pos, 'none', 'Handover: ' || term, actor);
  end loop;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, committee_id, source, meta)
  values (actor, 'term.rollover', 'committee', home, home, 'app', jsonb_build_object('term_label', term, 'new_chair_id', p_chair, 'new_secretary_id', p_secretary));
end;
$$;
revoke all on function public.hand_over(text, uuid, uuid) from public, anon;
grant execute on function public.hand_over(text, uuid, uuid) to authenticated, service_role;

create or replace function public.set_member_role(p_profile uuid, p_role public.committee_role, p_position public.committee_position, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  target record;
begin
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null then raise exception 'Member not found.'; end if;
  if not public.can_admin_committee(target.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can change roles.';
  end if;
  if target.membership_status <> 'active' then raise exception 'Only an active member can hold a role.'; end if;
  if p_profile = actor and not public.is_sc_officer() and p_role <> 'member' and p_role <> target.role then
    raise exception 'You can step down, but not give yourself a different role.';
  end if;
  if target.role = p_role and target."position" = p_position then return 'unchanged'; end if;
  perform public.guard_chair_appointment(target.role, p_role);
  if target.role = 'chair' and p_role <> 'chair' and not public.is_sc_officer()
     and not exists (select 1 from public.profiles where committee_id = target.committee_id and role = 'chair' and membership_status = 'active' and id <> target.id) then
    raise exception 'The committee would have no chair. Open Handover and name the next one.';
  end if;

  update public.profiles set role = p_role, "position" = p_position where id = target.id;
  insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, from_position, to_position, reason, actor_id)
  values (target.id, target.committee_id, 'role_changed', target.role::text, p_role::text, target."position"::text, p_position::text,
          nullif(trim(coalesce(p_reason, '')), ''), actor);
  return 'changed';
end;
$$;

-- The register needs to know who had joined by the day of the meeting.
drop function if exists public.committee_directory(uuid);
create function public.committee_directory(p_committee uuid default null)
returns table (id uuid, full_name text, role text, "position" text, avatar_url text, joined_date date)
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select p.id, p.full_name, p.role::text, p.position::text, p.avatar_url, p.joined_date
  from public.profiles p
  where p.membership_status = 'active'
    and (
      (p_committee is not null and public.is_sc_officer() and p.committee_id = p_committee)
      or (
        public.is_active_member()
        and p.committee_id = public.current_user_committee_id()
        and (p_committee is null or p_committee = public.current_user_committee_id())
      )
    )
  order by p.full_name
$$;
revoke all on function public.committee_directory(uuid) from public, anon;
grant execute on function public.committee_directory(uuid) to authenticated, service_role;

-- Adding the address of someone who already belongs to a committee used to promise they
-- would join. A check beside the list says so, without naming the other committee.
create or replace function public.refuse_place_for_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null and new.status = 'invited' and exists (
    select 1 from public.profiles p where lower(p.email) = lower(new.email) and p.membership_status = 'active' and p.committee_id is not null
  ) then
    raise exception 'That person already belongs to a committee on SCOS. An IOU officer can move them.';
  end if;
  return new;
end;
$$;
revoke all on function public.refuse_place_for_member() from public, anon, authenticated;
drop trigger if exists trg_roster_refuse_member on public.committee_roster;
create trigger trg_roster_refuse_member before insert or update of email on public.committee_roster
for each row execute function public.refuse_place_for_member();
