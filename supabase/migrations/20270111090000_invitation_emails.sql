-- Emailing the people on a committee's member list. Their role and position wait on the list, and
-- claim_member_place() gives them both at their first sign-in. This only remembers who was emailed.
alter table public.committee_roster
  add column if not exists emailed_at timestamptz,
  add column if not exists emailed_by uuid references public.profiles(id) on delete set null;

-- A new address has not been invited yet.
create or replace function public.roster_new_address()
returns trigger language plpgsql set search_path = public as $$
begin
  if lower(new.email) is distinct from lower(old.email) then new.emailed_at := null; new.emailed_by := null; end if;
  return new;
end $$;
drop trigger if exists trg_roster_new_address on public.committee_roster;
create trigger trg_roster_new_address before update of email on public.committee_roster for each row execute function public.roster_new_address();

-- A committee's list is kept by its chair and secretary, and by SC Officers for every committee:
-- a new committee has nobody inside yet who could invite the first person.
create or replace function public.keeps_member_list(p_committee uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_committee is not null and (public.is_sc_officer() or (public.is_committee_admin() and p_committee = public.current_user_committee_id()))
$$;
drop policy if exists "committee roster officer read" on public.committee_roster;
create policy "committee roster officer read" on public.committee_roster for select to authenticated using ((select public.is_sc_officer()));

drop function if exists public.save_member_place(uuid, text, text, public.committee_role, public.committee_position);
create or replace function public.save_member_place(p_place uuid, p_name text, p_email text, p_role public.committee_role, p_position public.committee_position, p_committee uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_committee uuid := coalesce(p_committee, public.current_user_committee_id());
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_email text := lower(nullif(trim(coalesce(p_email, '')), ''));
  v_id uuid;
  v_user uuid;
begin
  if not public.keeps_member_list(v_committee) then raise exception 'Only the chair or secretary can change the member list.'; end if;
  if v_name is null and v_email is null then raise exception 'Add a name or an email.'; end if;
  if length(v_name) > 120 then raise exception 'That name is too long.'; end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'That email does not look right.'; end if;
  if v_email is not null and exists (
    select 1 from public.committee_roster r where r.committee_id = v_committee and lower(r.email) = v_email and r.id is distinct from p_place and r.status <> 'revoked'
  ) then raise exception 'That email is already on the list.'; end if;
  -- An address whose invitation was withdrawn can be used again.
  if v_email is not null then
    delete from public.committee_roster r where r.committee_id = v_committee and lower(r.email) = v_email and r.status = 'revoked' and r.id is distinct from p_place;
  end if;

  if p_place is null then
    if (select count(*) from public.committee_roster r where r.committee_id = v_committee and r.status = 'invited') >= 500 then raise exception 'The list is full.'; end if;
    insert into public.committee_roster (committee_id, email, full_name, suggested_role, "position", invited_by)
    values (v_committee, v_email, v_name, p_role, p_position, auth.uid()) returning id into v_id;
  else
    update public.committee_roster set email = v_email, full_name = v_name, suggested_role = p_role, "position" = p_position
    where id = p_place and committee_id = v_committee and status = 'invited' returning id into v_id;
    if v_id is null then raise exception 'That person has already joined or is no longer on the list.'; end if;
  end if;

  if v_email is not null then
    select u.id into v_user from auth.users u join public.profiles p on p.id = u.id
      where lower(u.email) = v_email and u.email_confirmed_at is not null and p.committee_id is null and p.membership_status = 'pending_review' limit 1;
    if v_user is not null and public.claim_member_place(v_user) = v_committee then return 'joined'; end if;
  end if;
  return 'listed';
end $$;

create or replace function public.withdraw_member_place(p_place uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_committee_admin() or public.is_sc_officer()) then raise exception 'Only the chair or secretary can change the member list.'; end if;
  update public.committee_roster set status = 'revoked' where id = p_place and status = 'invited' and public.keeps_member_list(committee_id);
  if not found then raise exception 'That person has already joined or is no longer on the list.'; end if;
end $$;

-- Marks people as invited and returns who to write to. Marking comes first, so two people pressing
-- the button together send one email. Nobody can be written to twice in a day.
create or replace function public.invite_places(p_places uuid[])
returns table (id uuid, email text, full_name text, role public.committee_role, "position" public.committee_position, committee text, before timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_committee_admin() or public.is_sc_officer()) then raise exception 'Only the chair or secretary can invite people.'; end if;
  if coalesce(array_length(p_places, 1), 0) not between 1 and 50 then raise exception 'Invite between 1 and 50 people at a time.'; end if;
  return query
    with due as (
      select r.id, r.emailed_at from public.committee_roster r
      where r.id = any(p_places) and r.status = 'invited' and r.email is not null and public.keeps_member_list(r.committee_id)
        and (r.emailed_at is null or r.emailed_at < now() - interval '1 day')
      for update
    ), marked as (
      update public.committee_roster r set emailed_at = now(), emailed_by = auth.uid() from due where r.id = due.id
      returning r.id, r.email, r.full_name, r.suggested_role, r."position", r.committee_id, due.emailed_at as before
    )
    select m.id, m.email, m.full_name, m.suggested_role, m."position", c.name, m.before from marked m join public.committees c on c.id = m.committee_id;
end $$;
revoke all on function public.invite_places(uuid[]), public.roster_new_address(), public.keeps_member_list(uuid),
  public.save_member_place(uuid, text, text, public.committee_role, public.committee_position, uuid), public.withdraw_member_place(uuid) from public, anon, authenticated;
grant execute on function public.invite_places(uuid[]), public.save_member_place(uuid, text, text, public.committee_role, public.committee_position, uuid), public.withdraw_member_place(uuid) to authenticated;

-- When someone on the list signs in, the people waiting for them are told: the chair and secretary, and
-- whoever invited them, which is how an officer hears that a new committee has its first chair.
create or replace function public.tell_someone_joined()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (committee_id, recipient_id, type, title, body, href, category, actor_id)
  select new.committee_id, p.id, 'membership.joined', coalesce(nullif(trim(new.full_name), ''), new.email, 'Someone') || ' has joined SCOS',
    (select c.name from public.committees c where c.id = new.committee_id),
    case when p.committee_id = new.committee_id and p.role in ('chair', 'secretary') then '/admin/members'
         else '/officer/committees?c=' || coalesce((select c.slug from public.committees c where c.id = new.committee_id), new.committee_id::text) end,
    'membership', new.claimed_by
  from public.profiles p left join public.notification_preferences np on np.user_id = p.id and np.category = 'membership'
  where p.membership_status = 'active' and p.id is distinct from new.claimed_by and coalesce(np.in_app, true)
    and ((p.committee_id = new.committee_id and p.role in ('chair', 'secretary')) or (p.id in (new.invited_by, new.emailed_by) and p.platform_role = 'officer'));
  return null;
end $$;
revoke all on function public.tell_someone_joined() from public, anon, authenticated;
drop trigger if exists trg_roster_joined on public.committee_roster;
create trigger trg_roster_joined after update of status on public.committee_roster for each row
  when (old.status = 'invited' and new.status = 'claimed') execute function public.tell_someone_joined();
