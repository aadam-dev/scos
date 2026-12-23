-- Membership lifecycle: suspension and removal actually remove access; approvals,
-- role changes and transfers go through checked functions with a history.
--
-- Defects fixed (docs/audit: D-12 to D-14):
--   * The access helpers ignored membership status, so a suspended member (or a
--     suspended chair, with admin rights) kept reading and writing committee data
--     through the API.
--   * A member could update their own membership_status: a suspended member could
--     reinstate themselves, and an applicant could approve themselves.
--   * Chairs had no way to update anyone else's profile (no policy), so approving a
--     join request, the term rollover and transfers changed nothing while
--     reporting success.

alter type public.membership_status add value if not exists 'former';

alter table public.profiles
  add column if not exists status_reason text check (char_length(status_reason) <= 500),
  add column if not exists status_changed_at timestamptz,
  add column if not exists status_changed_by uuid references public.profiles (id) on delete set null;

-- ---------- access helpers: only active members count ----------
create or replace function public.current_user_committee_id()
returns uuid language sql stable security definer
set search_path = public set row_security = off as $$
  select p.committee_id from public.profiles p
  where p.id = auth.uid() and p.membership_status = 'active'
$$;

create or replace function public.current_user_role()
returns public.committee_role language sql stable security definer
set search_path = public set row_security = off as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.membership_status = 'active'
$$;

create or replace function public.is_sc_officer()
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select coalesce(
    (select p.platform_role = 'officer' and p.membership_status = 'active' from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

create or replace function public.can_read_committee(cid uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select coalesce(
    public.is_sc_officer()
    or (cid is not null and cid = public.current_user_committee_id()),
    false
  )
$$;

-- ---------- history ----------
create table if not exists public.membership_events (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  committee_id uuid references public.committees (id) on delete set null,
  action text not null check (action in ('approved', 'rejected', 'suspended', 'reinstated', 'offboarded', 'role_changed', 'transferred_out', 'transferred_in')),
  from_status text,
  to_status text,
  from_role text,
  to_role text,
  from_position text,
  to_position text,
  reason text check (char_length(reason) <= 500),
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists idx_membership_events_profile on public.membership_events (profile_id, created_at desc);
create index if not exists idx_membership_events_committee on public.membership_events (committee_id, created_at desc);
alter table public.membership_events enable row level security;
drop policy if exists "membership events read" on public.membership_events;
create policy "membership events read" on public.membership_events for select to authenticated
  using (
    profile_id = auth.uid()
    or public.is_sc_officer()
    or (committee_id = public.current_user_committee_id() and public.is_committee_admin())
  );
-- No write policies: rows are written only by the functions below.

-- ---------- direct edits can't touch membership, committee or role ----------
-- Requests from the API run as "authenticated"; the functions below run as their
-- owner, so this check can't be bypassed by a client.
create or replace function public.prevent_profile_privilege_escalation()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_sc_officer() then
    return new;
  end if;
  if new.membership_status is distinct from old.membership_status
     or new.committee_id is distinct from old.committee_id
     or new.role is distinct from old.role
     or new.email is distinct from old.email
     or new.status_reason is distinct from old.status_reason
     or new.status_changed_at is distinct from old.status_changed_at
     or new.status_changed_by is distinct from old.status_changed_by then
    raise exception 'Membership, committee and role changes go through the Members page.';
  end if;
  return new;
end;
$$;

-- Is the caller an active chair/secretary of this committee, or an officer?
create or replace function public.can_admin_committee(p_committee uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select public.is_sc_officer()
    or (p_committee is not null and public.is_committee_admin() and public.current_user_committee_id() = p_committee)
$$;

-- ---------- approve or reject a join request ----------
create or replace function public.decide_membership_request(p_request uuid, p_approve boolean)
returns text language plpgsql security definer
set search_path = public as $$
declare
  actor uuid := auth.uid();
  req record;
  applicant record;
begin
  select * into req from public.membership_requests where id = p_request for update;
  if req.id is null then raise exception 'Request not found.'; end if;
  if not public.can_admin_committee(req.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can decide this request.';
  end if;
  if req.status <> 'pending' then raise exception 'This request has already been decided.'; end if;

  select * into applicant from public.profiles where id = req.user_id for update;
  if applicant.id is null then raise exception 'The applicant no longer has an account.'; end if;
  if p_approve and applicant.membership_status <> 'pending_review' then
    raise exception 'This person is already a member or was removed. An IOU officer can help.';
  end if;

  update public.membership_requests
    set status = (case when p_approve then 'approved' else 'rejected' end)::public.membership_request_status, reviewed_by = actor, reviewed_at = now()
    where id = req.id;

  if p_approve then
    update public.profiles
      set committee_id = req.committee_id, membership_status = 'active', joined_date = coalesce(joined_date, current_date),
          status_reason = null, status_changed_at = now(), status_changed_by = actor
      where id = applicant.id;
  end if;

  insert into public.membership_events (profile_id, committee_id, action, from_status, to_status, actor_id)
  values (applicant.id, req.committee_id, case when p_approve then 'approved' else 'rejected' end,
          applicant.membership_status::text, case when p_approve then 'active' else applicant.membership_status::text end, actor);
  return case when p_approve then 'approved' else 'rejected' end;
end;
$$;

-- ---------- suspend, reinstate, remove ----------
create or replace function public.set_member_status(p_profile uuid, p_status text, p_reason text default null)
returns text language plpgsql security definer
set search_path = public as $$
declare
  actor uuid := auth.uid();
  target record;
  reason text := nullif(trim(coalesce(p_reason, '')), '');
  act text;
begin
  if p_status not in ('active', 'suspended', 'former') then raise exception 'Unknown membership status.'; end if;
  if p_profile = actor then raise exception 'You can''t change your own membership. Ask another officer of the committee or an IOU officer.'; end if;
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null then raise exception 'Member not found.'; end if;
  if not public.can_admin_committee(target.committee_id) then
    raise exception 'Only this committee''s chair or secretary, or an IOU officer, can change this membership.';
  end if;
  if target.role = 'chair' and not public.is_sc_officer() then
    raise exception 'Only an IOU officer can suspend or remove the committee chair.';
  end if;
  if target.platform_role = 'officer' and not public.is_sc_officer() then
    raise exception 'Only an IOU officer can change an officer''s membership.';
  end if;
  if target.membership_status::text = p_status then raise exception 'Nothing to change.'; end if;

  if p_status = 'suspended' then
    if target.membership_status <> 'active' then raise exception 'Only an active member can be suspended.'; end if;
    if reason is null or char_length(reason) < 3 then raise exception 'Give a reason for the suspension.'; end if;
    act := 'suspended';
  elsif p_status = 'former' then
    if target.membership_status not in ('active', 'suspended') then raise exception 'Only a member can be removed from the committee.'; end if;
    if reason is null or char_length(reason) < 3 then raise exception 'Give a reason for removing them from the committee.'; end if;
    act := 'offboarded';
  else
    if target.membership_status not in ('suspended', 'former') then raise exception 'Only a suspended or former member can be reinstated.'; end if;
    act := 'reinstated';
  end if;

  update public.profiles
    set membership_status = p_status::public.membership_status,
        role = case when p_status = 'former' then 'member'::public.committee_role else role end,
        "position" = case when p_status = 'former' then 'none'::public.committee_position else "position" end,
        status_reason = reason, status_changed_at = now(), status_changed_by = actor
    where id = target.id;

  insert into public.membership_events (profile_id, committee_id, action, from_status, to_status, from_role, to_role, from_position, to_position, reason, actor_id)
  values (target.id, target.committee_id, act, target.membership_status::text, p_status,
          target.role::text, case when p_status = 'former' then 'member' else target.role::text end,
          target."position"::text, case when p_status = 'former' then 'none' else target."position"::text end,
          reason, actor);
  return act;
end;
$$;

-- ---------- roles and positions ----------
create or replace function public.set_member_role(p_profile uuid, p_role public.committee_role, p_position public.committee_position, p_reason text default null)
returns text language plpgsql security definer
set search_path = public as $$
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

  update public.profiles set role = p_role, "position" = p_position where id = target.id;
  insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, from_position, to_position, reason, actor_id)
  values (target.id, target.committee_id, 'role_changed', target.role::text, p_role::text, target."position"::text, p_position::text,
          nullif(trim(coalesce(p_reason, '')), ''), actor);
  return 'changed';
end;
$$;

-- ---------- transfers ----------
create or replace function public.transfer_member(p_profile uuid, p_target_committee uuid, p_reason text default null)
returns text language plpgsql security definer
set search_path = public as $$
declare
  actor uuid := auth.uid();
  target record;
begin
  select * into target from public.profiles where id = p_profile for update;
  if target.id is null then raise exception 'Member not found.'; end if;
  if not public.can_admin_committee(target.committee_id) then
    raise exception 'Only the member''s current committee chair or secretary, or an IOU officer, can transfer them.';
  end if;
  if target.membership_status <> 'active' then raise exception 'Only an active member can be transferred.'; end if;
  if target.committee_id = p_target_committee then raise exception 'They are already in that committee.'; end if;
  if not exists (select 1 from public.committees c where c.id = p_target_committee) then raise exception 'Committee not found.'; end if;
  if target.role = 'chair' and not public.is_sc_officer() then raise exception 'Hand over the chair before transferring them.'; end if;

  update public.profiles set committee_id = p_target_committee, role = 'member', "position" = 'none',
    status_changed_at = now(), status_changed_by = actor where id = target.id;
  insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, reason, actor_id)
  values (target.id, target.committee_id, 'transferred_out', target.role::text, 'member', nullif(trim(coalesce(p_reason, '')), ''), actor),
         (target.id, p_target_committee, 'transferred_in', target.role::text, 'member', nullif(trim(coalesce(p_reason, '')), ''), actor);
  return 'transferred';
end;
$$;

revoke all on function public.decide_membership_request(uuid, boolean) from public, anon;
revoke all on function public.set_member_status(uuid, text, text) from public, anon;
revoke all on function public.set_member_role(uuid, public.committee_role, public.committee_position, text) from public, anon;
revoke all on function public.transfer_member(uuid, uuid, text) from public, anon;
revoke all on function public.can_admin_committee(uuid) from public, anon;
grant execute on function public.decide_membership_request(uuid, boolean) to authenticated;
grant execute on function public.set_member_status(uuid, text, text) to authenticated;
grant execute on function public.set_member_role(uuid, public.committee_role, public.committee_position, text) to authenticated;
grant execute on function public.transfer_member(uuid, uuid, text) to authenticated;
grant execute on function public.can_admin_committee(uuid) to authenticated;

-- ---------- chairs can see who is asking to join ----------
-- Applicants have no committee yet, so the committee profile policy hid their name and
-- email from the chair reviewing them.
create or replace function public.has_pending_request_to_my_committee(p_profile uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select public.is_committee_admin() and exists (
    select 1 from public.membership_requests r
    where r.user_id = p_profile and r.status = 'pending' and r.committee_id = public.current_user_committee_id()
  )
$$;
revoke all on function public.has_pending_request_to_my_committee(uuid) from public, anon;
grant execute on function public.has_pending_request_to_my_committee(uuid) to authenticated;
drop policy if exists "admins read applicants" on public.profiles;
create policy "admins read applicants" on public.profiles for select to authenticated
  using (public.has_pending_request_to_my_committee(id));
