-- Receipts: a photo or PDF attached to a ledger entry, kept as a document.
--
-- A receipt can carry names and account numbers, so it follows the ledger's own
-- rule (treasurer, chair, secretary, officers), not "anyone in the committee".

create or replace function public.can_read_document(d public.documents)
returns boolean
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  e record;
begin
  if d.deleted_at is not null then
    return false;
  end if;
  if d.owner_id = auth.uid() then
    return true;
  end if;

  if d.entity_type = 'awareness_entry' then
    select ae.cycle_id, ae.committee_id into e from public.awareness_entries ae where ae.id = d.entity_id;
    if not found then return false; end if;
    return (e.committee_id = public.current_user_committee_id() and public.is_active_member())
      or (public.is_sc_officer() and public.awareness_visible_to_officers(e.cycle_id, e.committee_id));
  end if;

  if d.entity_type = 'awareness_report' then
    select ar.cycle_id, ar.committee_id into e from public.awareness_reports ar where ar.id = d.entity_id;
    if not found then return false; end if;
    return (e.committee_id = public.current_user_committee_id() and public.is_active_member())
      or (public.is_sc_officer() and public.awareness_visible_to_officers(e.cycle_id, e.committee_id));
  end if;

  if d.entity_type = 'awareness_programme' then
    return public.is_sc_officer();
  end if;

  if d.entity_type = 'meeting' then
    if d.entity_id is null or not public.can_read_meeting(d.entity_id) then
      return false;
    end if;
    if public.can_manage_meeting(d.entity_id) or public.is_sc_officer() then
      return true;
    end if;
    if d.access = 'officers' then
      return false;
    end if;
    if d.access = 'participants' then
      return public.is_meeting_participant(d.entity_id);
    end if;
    return public.is_active_member();
  end if;

  if d.entity_type = 'finance_entry' then
    return public.is_sc_officer()
      or (d.committee_id = public.current_user_committee_id()
          and public.is_active_member()
          and (public.is_committee_admin() or public.is_committee_treasurer()));
  end if;

  if d.access = 'officers' then
    return public.is_sc_officer();
  end if;
  return public.is_sc_officer()
    or (d.committee_id is not null and d.committee_id = public.current_user_committee_id() and public.is_active_member());
end;
$$;

-- Only the people who keep the ledger attach to it, and only to their own entries.
create or replace function public.guard_finance_document()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and new.entity_type = 'finance_entry'
     and not (
       (public.is_committee_admin() or public.is_committee_treasurer())
       and exists (
         select 1 from public.finance_entries f
         where f.id = new.entity_id
           and f.committee_id = public.current_user_committee_id()
           and f.committee_id = new.committee_id
       )
     ) then
    raise exception 'Only the treasurer, chair or secretary can attach a receipt' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_finance_document() from public, anon, authenticated;

drop trigger if exists trg_finance_document on public.documents;
create trigger trg_finance_document
  before insert or update on public.documents
  for each row execute function public.guard_finance_document();
