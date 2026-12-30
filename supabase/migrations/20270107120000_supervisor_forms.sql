-- IOU's community service supervisor form, filled from the logbook, signed by the SC Officer
-- (or by whoever supervised service done elsewhere), then uploaded to IOU by the student.

-- What goes on a form about its owner, and the signature a supervisor saves. Only they can read it.
create table public.form_details (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  student_number text check (char_length(student_number) <= 40),
  country text check (char_length(country) <= 80),
  city text check (char_length(city) <= 80),
  sign_name text check (char_length(sign_name) <= 120),
  sign_email text check (char_length(sign_email) <= 254),
  signature text check (char_length(signature) <= 280000),
  updated_at timestamptz not null default now()
);
alter table public.form_details enable row level security;
create policy "own form details" on public.form_details for all to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()) and (select public.is_active_member()));
revoke all on public.form_details from anon, authenticated;
grant select, insert, update, delete on public.form_details to authenticated;

create table public.service_forms (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('committee', 'outside')),
  status text not null default 'sent' check (status in ('sent', 'returned', 'signed', 'uploaded', 'accepted', 'declined', 'withdrawn')),
  member_id uuid not null references public.profiles(id) on delete cascade,
  committee_id uuid references public.committees(id) on delete set null,
  -- As printed. Later changes to a profile or a log don't rewrite it.
  student_name text not null,
  student_number text not null check (char_length(student_number) between 2 and 40),
  work_type text not null check (work_type in ('online', 'ground', 'both')),
  organisation text not null check (char_length(organisation) between 2 and 200),
  country text not null check (char_length(country) between 2 and 80),
  city text not null check (char_length(city) between 2 and 80),
  starts_on date not null,
  ends_on date not null,
  minutes integer not null check (minutes between 1 and 60000),
  job_description text not null check (char_length(job_description) between 20 and 1200),
  activities jsonb not null default '[]',
  supervisor_name text check (char_length(supervisor_name) <= 120),
  supervisor_email text check (char_length(supervisor_email) <= 254),
  grade_relation text check (grade_relation in ('excellent', 'very_good', 'good', 'fair', 'poor')),
  grade_learning text check (grade_learning in ('excellent', 'very_good', 'good', 'fair', 'poor')),
  grade_quality text check (grade_quality in ('excellent', 'very_good', 'good', 'fair', 'poor')),
  remarks text check (char_length(remarks) <= 600),
  return_note text check (char_length(return_note) <= 600),
  signature text,
  signed_at timestamptz,
  signed_by uuid references public.profiles(id) on delete set null,
  code text unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{12}$'),
  link_hash text unique,
  link_until timestamptz,
  sent_at timestamptz not null default now(),
  uploaded_at timestamptz,
  answered_at timestamptz,
  iou_note text check (char_length(iou_note) <= 600),
  confirmed_at timestamptz,
  confirmed_by uuid references public.profiles(id) on delete set null,
  reminded integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_on <= ends_on),
  check (status not in ('signed', 'uploaded', 'accepted') or (signature is not null and signed_at is not null and code is not null
    and grade_relation is not null and grade_learning is not null and grade_quality is not null and supervisor_name is not null and supervisor_email is not null))
);
create index service_forms_member on public.service_forms (member_id, created_at desc);
create index service_forms_committee on public.service_forms (committee_id, status);
create index service_forms_waiting on public.service_forms (sent_at) where status = 'sent';
create table public.service_form_logs (
  form_id uuid not null references public.service_forms(id) on delete cascade,
  activity_id uuid not null references public.activities(id) on delete cascade,
  primary key (form_id, activity_id)
);
create index service_form_logs_activity on public.service_form_logs (activity_id);

alter table public.service_forms enable row level security;
alter table public.service_form_logs enable row level security;
create policy "forms read" on public.service_forms for select to authenticated using (
  (member_id = (select auth.uid()) and (select public.is_active_member()))
  or (select public.is_sc_officer())
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
);
create policy "form logs read" on public.service_form_logs for select to authenticated using (exists (select 1 from public.service_forms f where f.id = form_id));
revoke all on public.service_forms, public.service_form_logs from anon, authenticated;
grant select on public.service_form_logs to authenticated;
-- Everything but the signature and the link, which only the server reads.
grant select (id, kind, status, member_id, committee_id, student_name, student_number, work_type, organisation, country, city, starts_on, ends_on, minutes, job_description, activities,
  supervisor_name, supervisor_email, grade_relation, grade_learning, grade_quality, remarks, return_note, signed_at, signed_by, code, link_until, sent_at, uploaded_at, answered_at, iou_note, confirmed_at, confirmed_by, created_at, updated_at)
  on public.service_forms to authenticated;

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

  -- Hours written from a register follow the register, so only fill_hours() writes them.
  if current_setting('scos.filling', true) is distinct from 'yes' then
    if tg_op = 'INSERT' and (new.source_type is not null or new.source_id is not null) then
      raise exception 'Hours from a register are added by SCOS.';
    end if;
    if tg_op = 'UPDATE' and row (old.source_type, old.source_id) is distinct from row (new.source_type, new.source_id) then
      raise exception 'A log keeps the register it came from.';
    end if;
    if tg_op = 'UPDATE' and old.source_type is not null
      and row (old.title, old.date, old.category, old.description, old.duration_minutes, old.location, old.participation_type, old.expected_minutes)
      is distinct from row (new.title, new.date, new.category, new.description, new.duration_minutes, new.location, new.participation_type, new.expected_minutes) then
      raise exception 'These hours come from the register. Ask your chair or secretary to correct it there.';
    end if;
  end if;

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

  -- Moving with its supervisor form, whose own functions have checked who is asking.
  if not v_admin and current_setting('scos.form_step', true) is distinct from 'yes' and (
    (v_from <> v_to and not (v_from in ('draft', 'logged') and v_to in ('draft', 'logged')))
    or new.sent_without_evidence_reason is distinct from old.sent_without_evidence_reason
    or new.submitted_to_iou_at is distinct from old.submitted_to_iou_at
    or new.exported_at is distinct from old.exported_at
    or new.external_review_notes is distinct from old.external_review_notes
  ) then
    raise exception 'Only your chair or secretary moves a log on to IOU.';
  end if;

  if v_from <> v_to and current_setting('scos.form_step', true) is distinct from 'yes' and exists (
    select 1 from public.service_form_logs l join public.service_forms f on f.id = l.form_id
    where l.activity_id = new.id and (f.status = 'sent' or (v_to = 'logged' and f.status in ('signed', 'uploaded', 'accepted')))) then
    raise exception 'This log is on a supervisor form, so it moves with the form.';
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
      if not public.log_has_evidence(new.id) then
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

-- The logs on a form move together. The usual rules still run, except who may move them.
create or replace function public.move_form_logs(p_form uuid, p_to text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform set_config('scos.form_step', 'yes', true);
  update public.activities a set lifecycle_status = p_to::public.log_lifecycle_status
    from public.service_form_logs l where l.form_id = p_form and l.activity_id = a.id and a.lifecycle_status::text <> p_to
      and case p_to when 'submitted_to_iou' then a.lifecycle_status in ('logged', 'exported') else a.lifecycle_status = 'submitted_to_iou' end;
  perform set_config('scos.form_step', '', true);
end $$;
revoke all on function public.move_form_logs(uuid, text) from public, anon, authenticated;

create or replace function public.note_form(p_form uuid, p_step text, p_note text default null) returns void
language sql security definer set search_path to 'public' as $$
  select public.note_in_audit('service_form.' || p_step, 'service_form', f.id, f.committee_id, f.member_id,
    jsonb_strip_nulls(jsonb_build_object('title', f.student_name, 'minutes', f.minutes, 'reason', p_note))) from public.service_forms f where f.id = p_form
$$;
revoke all on function public.note_form(uuid, text, text) from public, anon, authenticated;

/** Send a form for signing: a new one, or one that was sent back. */
create or replace function public.send_service_form(p_form uuid, p_kind text, p_details jsonb, p_logs uuid[], p_link_hash text default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare me public.profiles; v_id uuid := p_form; v_old public.service_forms; v_committee text; v_logs uuid[]; v_n int; v_type text; v_from date; v_to date; v_mins int; v_list jsonb := '[]'; v_org text;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or not public.is_active_member() or me.platform_role = 'officer' then raise exception 'Only active members can send a supervisor form.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('service_form:' || me.id::text));
  if p_form is not null then
    select * into v_old from public.service_forms where id = p_form and member_id = me.id for update;
    if v_old.id is null or v_old.status <> 'returned' or v_old.kind <> p_kind then raise exception 'Only a form that was sent back can be changed.' using errcode = 'P0001'; end if;
    delete from public.service_form_logs where form_id = p_form;
  end if;

  if p_kind = 'committee' then
    select name into v_committee from public.committees where id = me.committee_id;
    v_org := 'IOU Student Committee: ' || regexp_replace(v_committee, ' Student Committee$', '');
    select array_agg(distinct x) into v_logs from unnest(coalesce(p_logs, '{}')) x;
    if coalesce(array_length(v_logs, 1), 0) = 0 then raise exception 'Choose at least one log for the form.' using errcode = 'P0001'; end if;
    if array_length(v_logs, 1) > 200 then raise exception 'One form can hold up to 200 logs.' using errcode = 'P0001'; end if;
    perform 1 from public.activities where id = any (v_logs) for update;
    select count(*), min(a.date), max(a.date), sum(p.claimed_minutes)::int,
      case when bool_and(a.participation_type = 'virtual') then 'online' when bool_or(a.participation_type = 'virtual') then 'both' else 'ground' end,
      jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'date', a.date, 'minutes', p.claimed_minutes, 'kind', a.category, 'register', coalesce(a.source_type in ('meeting', 'rep_meeting'), false)) order by a.date, a.title)
      into v_n, v_from, v_to, v_mins, v_type, v_list
    from public.activities a join public.activity_participants p on p.activity_id = a.id and p.member_id = me.id
    where a.id = any (v_logs) and a.committee_id = me.committee_id and a.lifecycle_status in ('logged', 'exported', 'submitted_to_iou') and p.claimed_minutes > 0;
    if v_n <> array_length(v_logs, 1) then raise exception 'Some of those logs can no longer go on a form. Open the page again.' using errcode = 'P0001'; end if;
    if exists (select 1 from unnest(v_logs) x where not public.log_has_evidence(x)) then raise exception 'Every log on the form needs its photo or file first.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.service_form_logs l join public.service_forms f on f.id = l.form_id where l.activity_id = any (v_logs) and f.status in ('sent', 'signed', 'uploaded', 'accepted')) then
      raise exception 'One of those logs is already on another form.' using errcode = 'P0001';
    end if;
  elsif p_kind = 'outside' then
    if p_link_hash is null or p_link_hash !~ '^[0-9a-f]{64}$' then raise exception 'The signing link is missing.' using errcode = 'P0001'; end if;
    v_org := btrim(p_details ->> 'organisation'); v_type := p_details ->> 'work_type'; v_from := (p_details ->> 'starts_on')::date; v_to := (p_details ->> 'ends_on')::date; v_mins := (p_details ->> 'minutes')::int;
    if coalesce(btrim(p_details ->> 'supervisor_name'), '') = '' or coalesce(btrim(p_details ->> 'supervisor_email'), '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'Add your supervisor''s name and email address.' using errcode = 'P0001';
    end if;
    if v_to > current_date + 1 then raise exception 'Send the form once the work is finished.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.profiles p where lower(p.email) = lower(btrim(p_details ->> 'supervisor_email')) and (p.id = me.id or p.platform_role = 'member')) then
      raise exception 'Your supervisor can''t be you or another committee member. Use the address of whoever supervised you.' using errcode = 'P0001';
    end if;
  else raise exception 'Unknown form.' using errcode = 'P0001'; end if;

  if v_id is null then v_id := gen_random_uuid(); end if;
  insert into public.service_forms as f (id, kind, member_id, committee_id, student_name, student_number, work_type, organisation, country, city, starts_on, ends_on, minutes, job_description, activities, supervisor_name, supervisor_email, link_hash, link_until)
  values (v_id, p_kind, me.id, me.committee_id, me.full_name, btrim(p_details ->> 'student_number'), v_type, v_org, btrim(p_details ->> 'country'), btrim(p_details ->> 'city'), v_from, v_to, v_mins, btrim(p_details ->> 'job_description'), v_list,
    case when p_kind = 'outside' then btrim(p_details ->> 'supervisor_name') end, case when p_kind = 'outside' then lower(btrim(p_details ->> 'supervisor_email')) end,
    p_link_hash, case when p_kind = 'outside' then now() + interval '30 days' end)
  on conflict (id) do update set status = 'sent', student_name = excluded.student_name, student_number = excluded.student_number, work_type = excluded.work_type, organisation = excluded.organisation, country = excluded.country, city = excluded.city,
    starts_on = excluded.starts_on, ends_on = excluded.ends_on, minutes = excluded.minutes, job_description = excluded.job_description, activities = excluded.activities, supervisor_name = excluded.supervisor_name, supervisor_email = excluded.supervisor_email,
    link_hash = excluded.link_hash, link_until = excluded.link_until, sent_at = now(), return_note = null, reminded = 0, updated_at = now();
  if p_kind = 'committee' then
    insert into public.service_form_logs select v_id, x from unnest(v_logs) x;
    perform public.move_form_logs(v_id, 'submitted_to_iou');
  end if;
  insert into public.form_details as d (profile_id, student_number, country, city) values (me.id, btrim(p_details ->> 'student_number'), btrim(p_details ->> 'country'), btrim(p_details ->> 'city'))
    on conflict (profile_id) do update set student_number = excluded.student_number, country = excluded.country, city = excluded.city, updated_at = now();
  perform public.note_form(v_id, 'send');
  return v_id;
end $$;
revoke all on function public.send_service_form(uuid, text, jsonb, uuid[], text) from public, anon;
grant execute on function public.send_service_form(uuid, text, jsonb, uuid[], text) to authenticated;

create or replace function public.write_signature(p_form uuid, p_grades jsonb, p_remarks text, p_name text, p_email text, p_signature text, p_by uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_code text := ''; v_bytes bytea := extensions.gen_random_bytes(12); k_letters constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
begin
  if coalesce(p_signature, '') !~ '^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$' then raise exception 'Add your signature first.' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_name), '') = '' or coalesce(btrim(p_email), '') = '' then raise exception 'Add your name and email for the form first.' using errcode = 'P0001'; end if;
  if p_grades ->> 'relation' is null or p_grades ->> 'learning' is null or p_grades ->> 'quality' is null then raise exception 'Give a grade in all three categories.' using errcode = 'P0001'; end if;
  for i in 0..11 loop v_code := v_code || substr(k_letters, (get_byte(v_bytes, i) & 31) + 1, 1); end loop;
  update public.service_forms set status = 'signed', grade_relation = p_grades ->> 'relation', grade_learning = p_grades ->> 'learning', grade_quality = p_grades ->> 'quality',
    remarks = nullif(btrim(p_remarks), ''), supervisor_name = btrim(p_name), supervisor_email = lower(btrim(p_email)), signature = p_signature, signed_at = now(), signed_by = p_by, code = v_code,
    link_hash = null, link_until = null, return_note = null, reminded = 0, updated_at = now() where id = p_form;
end $$;
revoke all on function public.write_signature(uuid, jsonb, text, text, text, text, uuid) from public, anon, authenticated;

create or replace function public.give_form_back(p_form uuid, p_note text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Say what needs changing, so the student can fix it.' using errcode = 'P0001'; end if;
  update public.service_forms set status = 'returned', return_note = left(btrim(p_note), 600), signature = null, signed_at = null, signed_by = null, code = null, grade_relation = null, grade_learning = null, grade_quality = null,
    remarks = null, link_hash = null, link_until = null, uploaded_at = null, answered_at = null, updated_at = now() where id = p_form;
  perform public.move_form_logs(p_form, 'logged');
end $$;
revoke all on function public.give_form_back(uuid, text) from public, anon, authenticated;

/** The SC Officer signs a committee form with their saved signature, sends it back, or takes a signature back. */
create or replace function public.decide_service_form(p_form uuid, p_step text, p_grades jsonb default null, p_remarks text default null, p_note text default null, p_sent_at timestamptz default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare f public.service_forms; d public.form_details;
begin
  if not public.is_sc_officer() then raise exception 'Only an SC Officer can sign these forms.' using errcode = '42501'; end if;
  select * into f from public.service_forms where id = p_form for update;
  if f.id is null or f.kind <> 'committee' then raise exception 'That form was not found.' using errcode = 'P0001'; end if;
  if f.member_id = auth.uid() then raise exception 'You can''t sign your own form. Ask another officer.' using errcode = 'P0001'; end if;
  if p_step in ('sign', 'return') then
    if f.status <> 'sent' then raise exception 'This form is not waiting for a signature.' using errcode = 'P0001'; end if;
    -- Sent back and sent again while this page was open: the officer signs what they read.
    if p_sent_at is distinct from f.sent_at then raise exception 'The student changed this form while you had it open. Read it again before you decide.' using errcode = 'P0001'; end if;
  end if;
  if p_step = 'sign' then
    select * into d from public.form_details where profile_id = auth.uid();
    perform public.write_signature(p_form, p_grades, p_remarks, d.sign_name, d.sign_email, d.signature, auth.uid());
    perform public.note_form(p_form, 'sign');
  elsif p_step = 'return' then
    perform public.give_form_back(p_form, p_note);
    perform public.note_form(p_form, 'return', btrim(p_note));
  elsif p_step = 'unsign' then
    if f.status not in ('signed', 'uploaded') then raise exception 'Only a signature IOU has not answered can be taken back.' using errcode = 'P0001'; end if;
    perform public.give_form_back(p_form, p_note);
    perform public.note_form(p_form, 'unsign', btrim(p_note));
  else raise exception 'Unknown step.' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.decide_service_form(uuid, text, jsonb, text, text, timestamptz) from public, anon;
grant execute on function public.decide_service_form(uuid, text, jsonb, text, text, timestamptz) to authenticated;

/** Whoever supervised service elsewhere, through the link emailed to them. The server calls this. */
create or replace function public.decide_outside_form(p_link_hash text, p_step text, p_grades jsonb, p_remarks text, p_name text, p_signature text, p_note text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare f public.service_forms;
begin
  select * into f from public.service_forms where link_hash = p_link_hash and kind = 'outside' and status = 'sent' and link_until > now() for update;
  if f.id is null then raise exception 'This link no longer works.' using errcode = 'P0001'; end if;
  if p_step = 'sign' then
    perform public.write_signature(f.id, p_grades, p_remarks, p_name, f.supervisor_email, p_signature, null);
    perform public.note_form(f.id, 'sign_outside');
  elsif p_step = 'return' then
    perform public.give_form_back(f.id, p_note);
    perform public.note_form(f.id, 'return', btrim(p_note));
  else raise exception 'Unknown step.' using errcode = 'P0001'; end if;
  return f.id;
end $$;
revoke all on function public.decide_outside_form(text, text, jsonb, text, text, text, text) from public, anon, authenticated;
grant execute on function public.decide_outside_form(text, text, jsonb, text, text, text, text) to service_role;

/** The student says where it has got to: taken back, uploaded to IOU, or what IOU answered. */
create or replace function public.report_service_form(p_form uuid, p_step text, p_note text default null) returns void
language plpgsql security definer set search_path to 'public' as $$
declare f public.service_forms;
begin
  select * into f from public.service_forms where id = p_form and member_id = auth.uid() for update;
  if f.id is null or not public.is_active_member() then raise exception 'That form was not found.' using errcode = 'P0001'; end if;
  if p_step = 'withdrawn' and f.status in ('sent', 'returned') then
    update public.service_forms set status = 'withdrawn', link_hash = null, link_until = null, updated_at = now() where id = p_form;
    perform public.move_form_logs(p_form, 'logged');
  elsif p_step = 'uploaded' and f.status = 'signed' then
    update public.service_forms set status = 'uploaded', uploaded_at = now(), reminded = 0, updated_at = now() where id = p_form;
  elsif p_step = 'not_uploaded' and f.status = 'uploaded' then
    update public.service_forms set status = 'signed', uploaded_at = null, reminded = 0, updated_at = now() where id = p_form;
  elsif p_step = 'accepted' and f.status = 'uploaded' then
    update public.service_forms set status = 'accepted', answered_at = now(), iou_note = nullif(btrim(p_note), ''), updated_at = now() where id = p_form;
  elsif p_step = 'declined' and f.status = 'uploaded' then
    if char_length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'Say what IOU told you, so it can be put right.' using errcode = 'P0001'; end if;
    update public.service_forms set status = 'declined', answered_at = now(), iou_note = btrim(p_note), updated_at = now() where id = p_form;
    perform public.move_form_logs(p_form, 'logged');
  else raise exception 'This form has moved on. Reload the page.' using errcode = 'P0001'; end if;
  perform public.note_form(p_form, p_step, nullif(btrim(p_note), ''));
end $$;
revoke all on function public.report_service_form(uuid, text, text) from public, anon;
grant execute on function public.report_service_form(uuid, text, text) to authenticated;

/** Someone other than the student confirms IOU's answer. Only then do the hours count as reviewed. */
create or replace function public.confirm_service_form(p_form uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare f public.service_forms;
begin
  select * into f from public.service_forms where id = p_form for update;
  if f.id is null or not (public.is_sc_officer() or (f.committee_id = public.current_user_committee_id() and public.is_committee_admin() and public.is_active_member())) then
    raise exception 'Only a chair, secretary or SC Officer can confirm this.' using errcode = 'P0001';
  end if;
  if f.member_id = auth.uid() then raise exception 'You can''t confirm your own hours. Ask your chair, secretary or SC Officer.' using errcode = 'P0001'; end if;
  if f.status <> 'accepted' then raise exception 'IOU has not approved this one yet.' using errcode = 'P0001'; end if;
  if f.confirmed_at is not null then return; end if;
  update public.service_forms set confirmed_at = now(), confirmed_by = auth.uid(), updated_at = now() where id = p_form;
  perform public.move_form_logs(p_form, 'iou_reviewed');
  perform public.note_form(p_form, 'confirm');
end $$;
revoke all on function public.confirm_service_form(uuid) from public, anon;
grant execute on function public.confirm_service_form(uuid) to authenticated;

/** What anyone with the code sees: enough to match the paper, and nothing more. */
create or replace function public.check_service_form(p_code text)
returns table (student_name text, organisation text, starts_on date, ends_on date, minutes integer, supervisor_name text, signed_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select f.student_name, f.organisation, f.starts_on, f.ends_on, f.minutes, f.supervisor_name, f.signed_at
  from public.service_forms f where f.code = p_code and f.status in ('signed', 'uploaded', 'accepted')
$$;
revoke all on function public.check_service_form(text) from public, anon, authenticated;
grant execute on function public.check_service_form(text) to service_role;

/** Reminders: upload a signed form after 3 and 10 days, record IOU's answer after 14 and 30. */
create or replace function public.claim_form_reminders() returns table (form_id uuid, member_id uuid, committee_id uuid, step text)
language sql security definer set search_path to 'public' as $$
  update public.service_forms f set reminded = reminded + 1
  where f.reminded < 2 and exists (select 1 from public.profiles p where p.id = f.member_id and p.membership_status = 'active') and (
    (f.status = 'signed' and f.signed_at < now() - (array[interval '3 days', interval '10 days'])[f.reminded + 1])
    or (f.status = 'uploaded' and f.uploaded_at < now() - (array[interval '14 days', interval '30 days'])[f.reminded + 1]))
  returning f.id, f.member_id, f.committee_id, f.status
$$;
revoke all on function public.claim_form_reminders() from public, anon, authenticated;
grant execute on function public.claim_form_reminders() to service_role;
