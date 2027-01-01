-- A disposable practice world inside this same project. Visitors who are not on a
-- committee list can explore SCOS without seeing or changing a real committee.
-- Practice accounts never receive platform_role = officer: that role can read
-- every live committee.

alter table public.committees
  add column if not exists is_sandbox boolean not null default false,
  add column if not exists sandbox_owner uuid references public.profiles (id) on delete set null;

alter table public.profiles
  add column if not exists sandbox_view text
    check (sandbox_view is null or sandbox_view in ('member', 'chair', 'secretary', 'treasurer', 'officer'));

create index if not exists idx_committees_sandbox_owner on public.committees (sandbox_owner) where is_sandbox;

-- ---------- who is an officer, and of which committees ----------
create or replace function public.is_sc_officer()
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select coalesce(
    (select p.platform_role = 'officer'
        and p.membership_status = 'active'
        and p.sandbox_view is null
        and not exists (select 1 from public.committees c where c.id = p.committee_id and c.is_sandbox)
     from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

create or replace function public.is_sandbox_officer()
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select coalesce(
    (select p.sandbox_view = 'officer' and p.membership_status = 'active' and p.platform_role is distinct from 'officer'
        and exists (
          select 1 from public.committees c
          where c.id = p.committee_id and c.is_sandbox and c.sandbox_owner = p.id
        )
     from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

create or replace function public.officer_sees_committee(p_committee uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select case
    when p_committee is null then public.is_sc_officer()
    when exists (select 1 from public.committees c where c.id = p_committee and c.is_sandbox) then
      public.is_sandbox_officer()
      and exists (select 1 from public.committees c where c.id = p_committee and c.sandbox_owner = auth.uid())
    else public.is_sc_officer()
  end
$$;

create or replace function public.officer_may(p_committee uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select public.officer_sees_committee(p_committee)
$$;

create or replace function public.can_read_committee(cid uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select coalesce(
    public.officer_sees_committee(cid)
    or (cid is not null and cid = public.current_user_committee_id()),
    false
  )
$$;

create or replace function public.can_admin_committee(p_committee uuid)
returns boolean language sql stable security definer
set search_path = public set row_security = off as $$
  select public.officer_may(p_committee)
    or (p_committee is not null and public.is_committee_admin() and public.current_user_committee_id() = p_committee)
$$;

create or replace function public.keeps_member_list(p_committee uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_committee is not null and (public.officer_may(p_committee) or (public.is_committee_admin() and p_committee = public.current_user_committee_id()))
$$;

revoke all on function public.is_sandbox_officer(), public.officer_sees_committee(uuid), public.officer_may(uuid) from public, anon;
grant execute on function public.is_sandbox_officer(), public.officer_sees_committee(uuid), public.officer_may(uuid) to authenticated, service_role;

-- Clients cannot mark a committee or a person as practice, or give themselves a practice view.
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
     or new.status_changed_by is distinct from old.status_changed_by
     or new.sandbox_view is distinct from old.sandbox_view
     or new.platform_role is distinct from old.platform_role then
    raise exception 'Membership, committee and role changes go through the Members page.';
  end if;
  if old.details_confirmed_at is not null and new.details_confirmed_at is distinct from old.details_confirmed_at then
    raise exception 'Your details are already confirmed.';
  end if;
  if (new.full_name is distinct from old.full_name or new.joined_date is distinct from old.joined_date)
     and (old.details_confirmed_at is not null or exists (select 1 from public.certificates c where c.member_id = old.id)) then
    raise exception 'Ask your chair or secretary to correct your name or the date you joined.';
  end if;
  return new;
end $$;

create or replace function public.guard_sandbox_committee()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' and (new.is_sandbox or new.sandbox_owner is not null) then
      raise exception 'Practice committees are opened from the membership page.';
    end if;
    if tg_op = 'UPDATE' and (new.is_sandbox is distinct from old.is_sandbox or new.sandbox_owner is distinct from old.sandbox_owner) then
      raise exception 'Practice committees are opened from the membership page.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_sandbox_committee on public.committees;
create trigger trg_guard_sandbox_committee before insert or update on public.committees
for each row execute function public.guard_sandbox_committee();

-- ---------- officer reads stay inside the committees that officer may see ----------
alter policy "officers read all committees" on public.committees
  using (public.officer_sees_committee(id));
alter policy "officers manage committees" on public.committees
  using (public.officer_sees_committee(id))
  with check (public.officer_sees_committee(id) and not is_sandbox);

alter policy "officers read all profiles" on public.profiles
  using (
    (public.is_sc_officer() and (committee_id is null or not exists (select 1 from public.committees c where c.id = profiles.committee_id and c.is_sandbox)))
    or (public.is_sandbox_officer() and public.officer_sees_committee(committee_id))
  );
alter policy "officers update profiles" on public.profiles
  using (public.officer_sees_committee(committee_id))
  with check (public.officer_sees_committee(committee_id) and platform_role is distinct from 'officer');

alter policy "audit log read" on public.audit_log
  using (
    public.officer_sees_committee(committee_id)
    or (
      committee_id is not null
      and committee_id = (select public.current_user_committee_id())
      and (
        (select public.is_committee_admin())
        or ((entity_type = 'finance_entries' or parent_type = 'finance_entry') and (select public.is_committee_treasurer()))
      )
    )
    or subject_id = (select auth.uid())
    or actor_id = (select auth.uid())
  );

alter policy "contacts read" on public.committee_contacts using (public.officer_sees_committee(committee_id));
alter policy "committee roster officer read" on public.committee_roster using (public.officer_sees_committee(committee_id));
alter policy "officers manage committee invites" on public.committee_invites
  using (public.officer_sees_committee(committee_id))
  with check (public.officer_sees_committee(committee_id));
alter policy "officers read finance entries" on public.finance_entries using (public.officer_sees_committee(committee_id));
alter policy "officers manage awareness reports" on public.awareness_reports
  using (public.officer_sees_committee(committee_id))
  with check (public.officer_sees_committee(committee_id));
alter policy "officers manage events" on public.events
  using (public.officer_sees_committee(committee_id))
  with check (public.officer_sees_committee(committee_id));
alter policy "rsvps read officers or committee admins" on public.event_rsvps
  using (
    exists (select 1 from public.events e where e.id = event_rsvps.event_id and public.officer_sees_committee(e.committee_id))
    or ((select public.is_committee_admin()) and exists (
      select 1 from public.events e
      where e.id = event_rsvps.event_id and e.committee_id = (select public.current_user_committee_id())
    ))
  );
alter policy "attendance officers manage" on public.event_attendance
  using (exists (select 1 from public.events e where e.id = event_attendance.event_id and public.officer_sees_committee(e.committee_id)))
  with check (exists (select 1 from public.events e where e.id = event_attendance.event_id and public.officer_sees_committee(e.committee_id)));

alter policy "awareness pings read" on public.awareness_pings
  using (public.officer_sees_committee(committee_id) or committee_id = (select public.current_user_committee_id()));
alter policy "rates read" on public.committee_rates
  using (public.officer_sees_committee(committee_id) or (committee_id = (select public.current_user_committee_id()) and (select public.is_money_person())));
alter policy "requests read" on public.officer_requests
  using (
    public.officer_sees_committee(committee_id)
    or author_id = (select auth.uid())
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
  );
alter policy "awards read" on public.prize_awards
  using (
    public.officer_sees_committee(committee_id)
    or profile_id = (select auth.uid())
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
  );
alter policy "reward claims read" on public.reward_claims
  using (
    public.officer_sees_committee(committee_id)
    or profile_id = (select auth.uid())
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
  );
alter policy "rep attendance read" on public.rep_attendance
  using (
    public.officer_sees_committee(committee_id)
    or profile_id = (select auth.uid())
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
  );
alter policy "semesters read" on public.committee_semesters
  using (public.officer_sees_committee(committee_id) or (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member())));
alter policy "meeting plans read" on public.committee_meeting_plans
  using (public.officer_sees_committee(committee_id) or (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member())));
alter policy "certificates read" on public.certificates
  using (
    member_id = (select auth.uid())
    or public.officer_sees_committee(committee_id)
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
  );
alter policy "membership events read" on public.membership_events
  using (
    profile_id = (select auth.uid())
    or public.officer_sees_committee(committee_id)
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
  );
alter policy "forms read" on public.service_forms
  using (
    (member_id = (select auth.uid()) and (select public.is_active_member()))
    or public.officer_sees_committee(committee_id)
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
  );
alter policy "recipients read" on public.announcement_recipients
  using (
    profile_id = (select auth.uid())
    or public.officer_sees_committee(committee_id)
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()) and (select public.is_committee_admin()))
  );
alter policy "funding read" on public.funding_requests
  using (
    (status <> 'draft' and public.officer_sees_committee(committee_id))
    or (committee_id = (select public.current_user_committee_id()) and (select public.is_money_person()))
  );
alter policy "officers read sent logs" on public.activities
  using (lifecycle_status in ('submitted_to_iou', 'iou_reviewed') and public.officer_sees_committee(committee_id));
alter policy "officers read sent evidence" on public.activity_media
  using (exists (
    select 1 from public.activities a
    where a.id = activity_media.activity_id
      and a.lifecycle_status in ('submitted_to_iou', 'iou_reviewed')
      and public.officer_sees_committee(a.committee_id)
  ));
alter policy "awareness entries read" on public.awareness_entries
  using (
    (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()))
    or (public.officer_sees_committee(committee_id) and public.awareness_visible_to_officers(cycle_id, committee_id))
  );
alter policy "awareness comments read" on public.awareness_comments
  using (exists (
    select 1 from public.awareness_reports r
    where r.id = awareness_comments.report_id
      and (
        (r.committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()))
        or (public.officer_sees_committee(r.committee_id) and r.status in ('submitted', 'returned', 'accepted'))
      )
  ));
alter policy "awareness comments insert" on public.awareness_comments
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.awareness_reports r
      where r.id = awareness_comments.report_id
        and (
          (r.committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()) and not awareness_comments.from_officer)
          or (public.officer_sees_committee(r.committee_id) and r.status in ('submitted', 'returned', 'accepted') and awareness_comments.from_officer)
        )
    )
  );
alter policy "awareness comments update" on public.awareness_comments
  using (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.awareness_reports r
      where r.id = awareness_comments.report_id
        and (
          (r.committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()))
          or public.officer_sees_committee(r.committee_id)
        )
    )
  )
  with check (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.awareness_reports r
      where r.id = awareness_comments.report_id
        and (
          (r.committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()))
          or public.officer_sees_committee(r.committee_id)
        )
    )
  );
alter policy "awareness sections read" on public.awareness_report_sections
  using (exists (
    select 1 from public.awareness_reports r
    where r.id = awareness_report_sections.report_id
      and (
        (r.committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()))
        or (public.officer_sees_committee(r.committee_id) and r.status in ('submitted', 'returned', 'accepted'))
      )
  ));
alter policy "awareness versions read" on public.awareness_report_versions
  using (exists (
    select 1 from public.awareness_reports r
    where r.id = awareness_report_versions.report_id
      and (
        (r.committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()))
        or public.officer_sees_committee(r.committee_id)
      )
  ));
alter policy "documents insert own" on public.documents
  with check (
    owner_id = (select auth.uid())
    and (select public.is_active_member())
    and (committee_id = (select public.current_user_committee_id()) or public.officer_sees_committee(committee_id))
  );
alter policy "documents update owner or admin" on public.documents
  using (
    public.officer_sees_committee(committee_id)
    or ((select public.is_active_member()) and (owner_id = (select auth.uid()) or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))))
  )
  with check (
    public.officer_sees_committee(committee_id)
    or ((select public.is_active_member()) and (owner_id = (select auth.uid()) or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))))
  );

-- Programme-wide officer tables stay closed to a practice officer.
-- awareness cycles, judging, funding pots, officer invites and All Rep codes
-- still use is_sc_officer(), which a practice account never satisfies.

create or replace function public.meetings_i_review()
returns setof uuid language sql stable security definer set search_path = public set row_security = off as $$
  select m.id from public.meetings m
  where public.officer_sees_committee(m.committee_id)
    or (m.committee_id = (select public.current_user_committee_id())
      and (m.chair_id = (select auth.uid())
        or (select exists (
          select 1 from public.profiles me
          where me.id = auth.uid() and me.committee_id = public.current_user_committee_id()
            and (me.role = 'chair' or me.position = 'vice_chair')))))
$$;

create or replace function public.meetings_i_read()
returns setof uuid language sql stable security definer set search_path = public set row_security = off as $$
  select m.id from public.meetings m
  where public.officer_sees_committee(m.committee_id)
    or (m.committee_id = (select public.current_user_committee_id())
      and ((select public.is_committee_admin()) or m.chair_id = (select auth.uid()) or m.secretary_id = (select auth.uid())
        or (m.status <> 'draft' and (m.visibility = 'committee' or m.id in (select public.meetings_i_was_invited_to())))))
$$;

alter policy "committee meetings read" on public.meetings using (
  public.officer_sees_committee(committee_id)
  or (committee_id = (select public.current_user_committee_id())
    and ((select public.is_committee_admin()) or chair_id = (select auth.uid()) or secretary_id = (select auth.uid())
      or (status <> 'draft' and (visibility = 'committee' or id in (select public.meetings_i_was_invited_to())))))
);

create or replace function public.can_read_meeting(p_meeting uuid)
returns boolean language sql stable security definer set search_path = public set row_security = off as $$
  select exists (
    select 1 from public.meetings m
    where m.id = p_meeting
      and (
        public.officer_sees_committee(m.committee_id)
        or (
          m.committee_id = public.current_user_committee_id()
          and (
            public.can_manage_meeting(m.id)
            or (m.status <> 'draft' and (m.visibility = 'committee' or public.is_meeting_participant(m.id)))
          )
        )
      )
  )
$$;

create or replace function public.can_review_minutes(p_meeting uuid)
returns boolean language sql stable security definer set search_path = public set row_security = off as $$
  select exists (
    select 1 from public.meetings m
    where m.id = p_meeting
      and (
        public.officer_sees_committee(m.committee_id)
        or (
          m.committee_id = public.current_user_committee_id()
          and (
            m.chair_id = auth.uid()
            or exists (
              select 1 from public.profiles me
              where me.id = auth.uid() and me.committee_id = m.committee_id
                and (me.role = 'chair' or me.position = 'vice_chair')
            )
          )
        )
      )
  )
$$;

create or replace function public.can_read_announcement(a public.announcements)
returns boolean language sql stable security definer set search_path = public as $$
  select public.officer_sees_committee(a.committee_id) or (
    a.published_at <= now() and a.withdrawn_at is null and public.is_active_member() and (
      exists (select 1 from public.announcement_recipients r where r.announcement_id = a.id and r.profile_id = auth.uid())
      or case
        when a.scope = 'committee' then a.committee_id = public.current_user_committee_id()
        when a.audience = 'everyone' then not exists (select 1 from public.committees c where c.id = public.current_user_committee_id() and c.is_sandbox)
        when a.audience = 'committees' then public.current_user_committee_id() = any (a.committee_ids)
        else public.is_committee_admin()
      end
    )
  )
$$;

create or replace function public.can_read_document(d public.documents)
returns boolean language plpgsql stable security definer set search_path = public set row_security = off as $$
declare e record;
begin
  if d.deleted_at is not null then return false; end if;
  if not (public.is_active_member() or public.is_sc_officer() or public.is_sandbox_officer()) then return false; end if;
  if d.owner_id = auth.uid() then return true; end if;
  if d.access = 'admins' then return public.can_admin_committee(d.committee_id); end if;

  if d.entity_type = 'activity' then
    select x.committee_id, x.created_by, x.lifecycle_status::text as stage into e from public.activities x where x.id = d.entity_id;
    if not found then return false; end if;
    if public.officer_sees_committee(e.committee_id) and e.stage in ('submitted_to_iou', 'iou_reviewed') then return true; end if;
    return e.committee_id = public.current_user_committee_id() and public.is_active_member()
      and (public.is_committee_admin() or e.created_by = auth.uid()
        or exists (select 1 from public.activity_participants p where p.activity_id = d.entity_id and p.member_id = auth.uid()));
  end if;

  if d.entity_type = 'awareness_entry' then
    select ae.cycle_id, ae.committee_id into e from public.awareness_entries ae where ae.id = d.entity_id;
    if not found then return false; end if;
    return (e.committee_id = public.current_user_committee_id() and public.is_active_member())
      or (public.officer_sees_committee(e.committee_id) and public.awareness_visible_to_officers(e.cycle_id, e.committee_id));
  end if;

  if d.entity_type = 'awareness_report' then
    select ar.cycle_id, ar.committee_id into e from public.awareness_reports ar where ar.id = d.entity_id;
    if not found then return false; end if;
    return (e.committee_id = public.current_user_committee_id() and public.is_active_member())
      or (public.officer_sees_committee(e.committee_id) and public.awareness_visible_to_officers(e.cycle_id, e.committee_id));
  end if;

  if d.entity_type in ('awareness_programme', 'programme') then return public.is_sc_officer(); end if;

  if d.entity_type = 'meeting' then
    if d.entity_id is null or not public.can_read_meeting(d.entity_id) then return false; end if;
    if public.can_manage_meeting(d.entity_id) or public.officer_sees_committee(d.committee_id) then return true; end if;
    if d.access = 'officers' then return false; end if;
    if d.access = 'participants' then return public.is_meeting_participant(d.entity_id); end if;
    return public.is_active_member();
  end if;

  if d.entity_type = 'funding_request' then
    return (d.committee_id = public.current_user_committee_id() and public.is_money_person())
      or (public.officer_sees_committee(d.committee_id) and exists (select 1 from public.funding_requests f where f.id = d.entity_id and f.status <> 'draft'));
  end if;

  if d.entity_type = 'finance_entry' then
    return public.officer_sees_committee(d.committee_id)
      or (d.committee_id = public.current_user_committee_id() and public.is_active_member() and (public.is_committee_admin() or public.is_committee_treasurer()));
  end if;

  if d.access = 'officers' then return public.officer_sees_committee(d.committee_id); end if;
  return public.officer_sees_committee(d.committee_id)
    or (d.committee_id is not null and d.committee_id = public.current_user_committee_id() and public.is_active_member());
end $$;
