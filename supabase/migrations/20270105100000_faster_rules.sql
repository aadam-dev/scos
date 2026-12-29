-- The same access rules, asked once per read instead of once per row.
-- Reading 400 attendance rows took half a second, and grew with every meeting in the programme.

-- It read profiles through the profiles rules, which asked about every applicant on the way.
create or replace function public.is_active_member()
returns boolean language sql stable security definer set search_path = public set row_security = off as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.membership_status = 'active' and p.committee_id is not null
  )
$$;

create or replace function public.meetings_i_manage()
returns setof uuid language sql stable security definer set search_path = public set row_security = off as $$
  select m.id from public.meetings m
  where m.committee_id = (select public.current_user_committee_id())
    and ((select public.is_committee_admin()) or m.chair_id = (select auth.uid()) or m.secretary_id = (select auth.uid()))
$$;

create or replace function public.meetings_i_review()
returns setof uuid language sql stable security definer set search_path = public set row_security = off as $$
  select m.id from public.meetings m
  where (select public.is_sc_officer())
    or (m.committee_id = (select public.current_user_committee_id())
      and (m.chair_id = (select auth.uid())
        or (select exists (
          select 1 from public.profiles me
          where me.id = auth.uid() and me.committee_id = public.current_user_committee_id()
            and (me.role = 'chair' or me.position = 'vice_chair')))))
$$;

create or replace function public.meetings_i_was_invited_to()
returns setof uuid language sql stable security definer set search_path = public set row_security = off as $$
  select mp.meeting_id from public.meeting_participants mp where mp.profile_id = (select auth.uid())
$$;

create or replace function public.meetings_i_read()
returns setof uuid language sql stable security definer set search_path = public set row_security = off as $$
  select m.id from public.meetings m
  where (select public.is_sc_officer())
    or (m.committee_id = (select public.current_user_committee_id())
      and ((select public.is_committee_admin()) or m.chair_id = (select auth.uid()) or m.secretary_id = (select auth.uid())
        or (m.status <> 'draft' and (m.visibility = 'committee' or m.id in (select public.meetings_i_was_invited_to())))))
$$;

create or replace function public.applicants_to_my_committee()
returns setof uuid language sql stable security definer set search_path = public set row_security = off as $$
  select r.user_id from public.membership_requests r
  where (select public.is_committee_admin()) and r.status = 'pending'
    and r.committee_id = (select public.current_user_committee_id())
$$;

revoke all on function public.meetings_i_manage(), public.meetings_i_review(), public.meetings_i_was_invited_to(),
  public.meetings_i_read(), public.applicants_to_my_committee() from public, anon;
grant execute on function public.meetings_i_manage(), public.meetings_i_review(), public.meetings_i_was_invited_to(),
  public.meetings_i_read(), public.applicants_to_my_committee() to authenticated, service_role;

alter policy "attendance read own or admin" on public.attendance using (
  member_id = (select auth.uid())
  or meeting_id in (select public.meetings_i_manage())
  or meeting_id in (select public.meetings_i_review()));

alter policy "minutes read" on public.meeting_minutes using (
  meeting_id in (select public.meetings_i_manage())
  or (status <> 'draft' and meeting_id in (select public.meetings_i_review()))
  or (status = 'published' and meeting_id in (select public.meetings_i_read())));

alter policy "minutes revisions read" on public.meeting_minutes_revisions using (
  meeting_id in (select public.meetings_i_manage()) or meeting_id in (select public.meetings_i_review()));

alter policy "meeting participants manage" on public.meeting_participants using (
  meeting_id in (select public.meetings_i_manage()));

alter policy "meeting participants read" on public.meeting_participants using (
  profile_id = (select auth.uid()) or meeting_id in (select public.meetings_i_read()));

alter policy "resolutions read" on public.meeting_resolutions using (
  meeting_id in (select public.meetings_i_read()));

alter policy "committee meetings read" on public.meetings using (
  (select public.is_sc_officer())
  or (committee_id = (select public.current_user_committee_id())
    and ((select public.is_committee_admin()) or chair_id = (select auth.uid()) or secretary_id = (select auth.uid())
      or (status <> 'draft' and (visibility = 'committee' or id in (select public.meetings_i_was_invited_to()))))));

alter policy "admins read applicants" on public.profiles using (
  id in (select public.applicants_to_my_committee()));
