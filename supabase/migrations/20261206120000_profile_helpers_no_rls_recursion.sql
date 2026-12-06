-- Profile policies call these helpers. If the helper reads profiles as the
-- signed-in user, Postgres re-enters profiles RLS and hits a stack overflow,
-- so every member looks signed-out of their committee.
-- Security definer plus row_security off reads the caller's own row once.

create or replace function public.current_user_committee_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.committee_id
  from public.profiles p
  where p.id = auth.uid()
$$;

create or replace function public.current_user_role()
returns public.committee_role
language sql
stable
security definer
set search_path = public
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
$$;

create or replace function public.is_committee_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('chair', 'secretary'), false)
$$;

alter function public.current_user_committee_id() set row_security = off;
alter function public.current_user_role() set row_security = off;
alter function public.is_committee_admin() set row_security = off;
alter function public.is_sc_officer() set row_security = off;
alter function public.can_read_committee(uuid) set row_security = off;
alter function public.is_committee_treasurer() set row_security = off;

revoke all on function public.current_user_committee_id() from public, anon;
revoke all on function public.current_user_role() from public, anon;
revoke all on function public.is_committee_admin() from public, anon;
grant execute on function public.current_user_committee_id() to authenticated, service_role;
grant execute on function public.current_user_role() to authenticated, service_role;
grant execute on function public.is_committee_admin() to authenticated, service_role;
