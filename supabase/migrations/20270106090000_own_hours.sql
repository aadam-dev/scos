-- Nobody confirms their own service hours: a chair's or secretary's log is marked as reviewed by the other one.
CREATE OR REPLACE FUNCTION public.guard_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_admin boolean;
  v_from text;
  v_to text;
  v_edited boolean;
begin
  -- The seed, crons and migrations. People always have an id.
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  v_admin := public.can_admin_committee(coalesce(old.committee_id, new.committee_id)) and public.is_committee_admin();

  if tg_op = 'INSERT' then
    if new.lifecycle_status not in ('draft', 'logged') or new.submitted_to_iou_at is not null or new.sent_without_evidence_reason is not null then
      raise exception 'A new log starts with the committee, not with IOU.';
    end if;
    if new.duration_minutes < 1 or new.duration_minutes > (case when new.category in ('IOU Insights article', 'Research paper or book') then 2160 else 1440 end) then
      raise exception 'One log covers a single day, so up to 24 hours. Writing for IOU can be up to 36.';
    end if;
    if new.date > current_date + 1 then
      raise exception 'Log it once it has happened.';
    end if;
    if public.semester_closed(new.committee_id, new.date) then
      raise exception 'That semester is closed, so nothing can be added to it.';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.lifecycle_status in ('submitted_to_iou', 'iou_reviewed') then
      raise exception 'This log is with IOU, so it cannot be removed.';
    end if;
    if public.semester_closed(old.committee_id, old.date) then
      raise exception 'That semester is closed, so its logs cannot be removed.';
    end if;
    return old;
  end if;

  v_from := old.lifecycle_status::text;
  v_to := new.lifecycle_status::text;
  v_edited := row (old.title, old.date, old.category, old.description, old.duration_minutes, old.location, old.participation_type, old.expected_minutes)
    is distinct from row (new.title, new.date, new.category, new.description, new.duration_minutes, new.location, new.participation_type, new.expected_minutes);

  if new.committee_id is distinct from old.committee_id or new.created_by is distinct from old.created_by then
    raise exception 'A log stays with the person and committee that wrote it.';
  end if;
  if v_edited and v_from in ('submitted_to_iou', 'iou_reviewed') then
    raise exception 'This log is with IOU. Take it back before changing it.';
  end if;
  if v_edited and (public.semester_closed(old.committee_id, old.date) or public.semester_closed(new.committee_id, new.date)) then
    raise exception 'That semester is closed, so its logs cannot be changed.';
  end if;

  if not v_admin and (
    (v_from <> v_to and not (v_from in ('draft', 'logged') and v_to in ('draft', 'logged')))
    or new.sent_without_evidence_reason is distinct from old.sent_without_evidence_reason
    or new.submitted_to_iou_at is distinct from old.submitted_to_iou_at
    or new.exported_at is distinct from old.exported_at
    or new.external_review_notes is distinct from old.external_review_notes
  ) then
    raise exception 'Only your chair or secretary moves a log on to IOU.';
  end if;

  if v_from <> v_to then
    if not (v_from || '>' || v_to) = any (array[
      'draft>logged', 'logged>draft', 'logged>exported', 'exported>logged',
      'logged>submitted_to_iou', 'exported>submitted_to_iou', 'submitted_to_iou>logged',
      'submitted_to_iou>iou_reviewed', 'iou_reviewed>submitted_to_iou'
    ]) then
      raise exception 'A log goes to IOU before it can be reviewed there.';
    end if;
    if v_to = 'iou_reviewed' and (new.created_by = auth.uid()
      or exists (select 1 from public.activity_participants p where p.activity_id = new.id and p.member_id = auth.uid())) then
      raise exception 'You can''t mark your own hours as reviewed. Ask your chair or secretary to do it.';
    end if;
    if v_to = 'submitted_to_iou' and v_from <> 'iou_reviewed' then
      new.sent_without_evidence_reason := nullif(trim(coalesce(new.sent_without_evidence_reason, '')), '');
      if not exists (select 1 from public.activity_media m where m.activity_id = new.id)
        and not exists (select 1 from public.documents d where d.entity_type = 'activity' and d.entity_id = new.id and d.deleted_at is null) then
        if coalesce(length(new.sent_without_evidence_reason), 0) < 5 then
          raise exception 'IOU asks for evidence. Add a photo or file, or say why there is none.';
        end if;
      else
        new.sent_without_evidence_reason := null;
      end if;
      new.submitted_to_iou_at := now();
    elsif v_to = 'logged' then
      new.submitted_to_iou_at := null;
      new.sent_without_evidence_reason := null;
    end if;
  end if;
  return new;
end;
$function$;
