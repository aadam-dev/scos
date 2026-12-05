-- Treasurers (committee position) can manage their own committee ledger.
-- Chair/secretary keep access via is_committee_admin(); officers stay read-only.

create or replace function public.is_committee_treasurer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select p.position = 'treasurer'::public.committee_position
        and p.membership_status = 'active'
      from public.profiles p
      where p.id = auth.uid()
    ),
    false
  );
$$;

revoke all on function public.is_committee_treasurer() from public, anon;
grant execute on function public.is_committee_treasurer() to authenticated, service_role;

drop policy if exists "committee admins manage finance entries" on public.finance_entries;
create policy "committee admins manage finance entries"
on public.finance_entries for all
to authenticated
using (
  committee_id = public.current_user_committee_id()
  and (public.is_committee_admin() or public.is_committee_treasurer())
)
with check (
  committee_id = public.current_user_committee_id()
  and (public.is_committee_admin() or public.is_committee_treasurer())
);
