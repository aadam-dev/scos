-- The member list works without emails, and a place on it is only taken once an email is confirmed.
-- Saved links for the QR code tool: one set for the committee, one for each person.

-- ── Positions ──────────────────────────────────────────────────────────────
-- A title only. It does not open the ledger; the Treasurer position does.
alter type public.committee_position add value if not exists 'assistant_treasurer' after 'treasurer';

-- ── Member list ────────────────────────────────────────────────────────────
alter table public.committee_roster alter column email drop not null;
alter table public.committee_roster add column if not exists position public.committee_position not null default 'none';
alter table public.committee_roster add constraint committee_roster_someone
  check (nullif(trim(coalesce(email, '')), '') is not null or length(trim(coalesce(full_name, ''))) >= 2);

-- Changes go through the functions below, which check who is asking.
drop policy if exists "committee roster admin write" on public.committee_roster;
revoke insert, update, delete on public.committee_roster from authenticated, anon;

-- Joins someone to the place kept for their email. Only for a confirmed email, and only for
-- someone who is not in a committee yet. Returns the committee, or null when nothing matched.
create or replace function public.claim_member_place(p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  v_place record;
  v_done uuid;
begin
  select lower(u.email) into v_email from auth.users u where u.id = p_user and u.email_confirmed_at is not null;
  if v_email is null then return null; end if;
  select * into v_place from public.committee_roster r
    where lower(r.email) = v_email and r.status = 'invited' order by r.created_at limit 1 for update;
  if v_place.id is null then return null; end if;

  update public.profiles set
    committee_id = v_place.committee_id,
    full_name = coalesce(nullif(trim(v_place.full_name), ''), full_name),
    role = v_place.suggested_role,
    "position" = v_place."position",
    joined_date = coalesce(joined_date, current_date),
    membership_status = 'active', status_reason = null, status_changed_at = now()
  where id = p_user and committee_id is null and membership_status = 'pending_review'
  returning committee_id into v_done;
  if v_done is null then return null; end if;

  update public.committee_roster set status = 'claimed', claimed_by = p_user, claimed_at = now() where id = v_place.id;
  -- Anything they had asked for while waiting is settled by this.
  update public.membership_requests set
    status = (case when committee_id = v_done then 'approved' else 'rejected' end)::public.membership_request_status, reviewed_at = now()
  where user_id = p_user and status = 'pending';
  return v_done;
end $$;
revoke all on function public.claim_member_place(uuid) from public, anon, authenticated;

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
  perform public.claim_member_place(new.id);
  return new;
end $$;

create or replace function public.handle_confirmed_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.claim_member_place(new.id);
  return new;
end $$;
revoke all on function public.handle_confirmed_user() from public, anon, authenticated;
drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.handle_confirmed_user();

-- Adds someone, or changes their details until they join. Returns 'listed', or 'joined' when that
-- person had already signed in and was waiting.
create or replace function public.save_member_place(p_place uuid, p_name text, p_email text, p_role public.committee_role, p_position public.committee_position)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_committee uuid := public.current_user_committee_id();
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_email text := lower(nullif(trim(coalesce(p_email, '')), ''));
  v_id uuid;
  v_user uuid;
begin
  if v_committee is null or not public.is_committee_admin() then raise exception 'Only the chair or secretary can change the member list.'; end if;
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
  if not public.is_committee_admin() then raise exception 'Only the chair or secretary can change the member list.'; end if;
  update public.committee_roster set status = 'revoked' where id = p_place and committee_id = public.current_user_committee_id() and status = 'invited';
  if not found then raise exception 'That person has already joined or is no longer on the list.'; end if;
end $$;

-- ── Saved links ────────────────────────────────────────────────────────────
create table public.saved_links (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  -- Empty for the committee's own links.
  owner_id uuid references public.profiles (id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 60),
  url text not null check (length(url) <= 600 and url ~* '^https://[^\s/@]+\.[^\s/@]+([/?#]\S*)?$'),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index saved_links_committee_idx on public.saved_links (committee_id, created_at);
alter table public.saved_links enable row level security;
revoke all on public.saved_links from anon, authenticated;
grant select, delete on public.saved_links to authenticated;
grant insert (committee_id, owner_id, title, url) on public.saved_links to authenticated;

create policy "links read" on public.saved_links for select to authenticated using (
  committee_id = (select public.current_user_committee_id()) and (owner_id is null or owner_id = (select auth.uid()))
);
create policy "links add" on public.saved_links for insert to authenticated with check (
  committee_id = (select public.current_user_committee_id())
  and (owner_id = (select auth.uid()) or (owner_id is null and (select public.is_committee_admin())))
);
create policy "links remove" on public.saved_links for delete to authenticated using (
  committee_id = (select public.current_user_committee_id())
  and (owner_id = (select auth.uid()) or (owner_id is null and (select public.is_committee_admin())))
);

create or replace function public.limit_saved_links()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.saved_links l where l.committee_id = new.committee_id and l.owner_id is not distinct from new.owner_id) >= 20 then
    raise exception 'You can keep 20 links. Remove one first.';
  end if;
  return new;
end $$;
revoke all on function public.limit_saved_links() from public, anon, authenticated;
create trigger trg_limit_saved_links before insert on public.saved_links for each row execute function public.limit_saved_links();
create trigger trg_audit_saved_links after insert or update or delete on public.saved_links for each row execute function public.audit_row_change();

do $$ declare f text; begin
  foreach f in array array[
    'save_member_place(uuid, text, text, public.committee_role, public.committee_position)', 'withdraw_member_place(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
