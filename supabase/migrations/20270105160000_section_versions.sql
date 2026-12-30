-- Each written section of an Awareness report counts its versions, so words typed on an old copy
-- (a phone that was offline) can't replace what someone else wrote since.
alter table public.awareness_report_sections add column if not exists version integer not null default 0;

-- Handover: whoever stops being secretary keeps another position such as treasurer, and the question whether
-- a chair is left is asked again once nobody else can change the roles.
CREATE OR REPLACE FUNCTION public.hand_over(p_term text, p_chair uuid, p_secretary uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- One change of roles at a time per committee. Whoever waited is checked again: they may have just handed it over.
  perform 1 from public.committees where id = home for update;
  if not public.is_committee_admin() or (p_chair is not null and public.current_user_role()::text <> 'chair' and not public.is_sc_officer()) then
    raise exception 'The committee has just been handed over. Reload the page.';
  end if;
  perform 1 from public.profiles where committee_id = home for update;
  if p_chair is null and exists (select 1 from public.profiles where id = p_secretary and role = 'chair') then
    raise exception 'Name the next chair too, or the committee is left without one.';
  end if;
  if (select count(*) from public.profiles where id in (p_chair, p_secretary) and committee_id = home and membership_status = 'active' and platform_role is distinct from 'officer')
     <> (p_chair is not null)::int + (p_secretary is not null)::int then
    raise exception 'Choose active members of this committee.';
  end if;

  for person in
    select id, role::text as role, "position"::text as pos from public.profiles
    where committee_id = home and (id in (p_chair, p_secretary)
      or (p_chair is not null and role = 'chair') or (p_secretary is not null and role = 'secretary'))
    order by id = actor -- last, or they lose the right to change the others halfway through
  loop
    next_role := case when person.id = p_chair then 'chair' when person.id = p_secretary then 'secretary' else 'member' end;
    continue when next_role = person.role;
    update public.profiles set role = next_role::public.committee_role, "position" = case when next_role = 'member' then "position" else 'none' end where id = person.id;
    insert into public.membership_events (profile_id, committee_id, action, from_role, to_role, from_position, to_position, reason, actor_id)
    values (person.id, home, 'role_changed', person.role, next_role, person.pos, case when next_role = 'member' then person.pos else 'none' end, 'Handover: ' || term, actor);
  end loop;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, committee_id, source, meta)
  values (actor, 'term.rollover', 'committee', home, home, 'app', jsonb_build_object('term_label', term, 'new_chair_id', p_chair, 'new_secretary_id', p_secretary));
end;
$function$;
