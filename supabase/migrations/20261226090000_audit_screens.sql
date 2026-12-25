-- What the audit screens need from the audit trail.
--
--   * Every row says which record it is about (meta.title), so an entry still
--     reads properly after the record is renamed or deleted.
--   * Every row knows its parent (parent_type, parent_id), so a meeting's
--     history includes its minutes, invitations, attendance and documents.
--   * Check-in codes are never copied into the log.
--   * An account's row records only what governs it (role, position, membership,
--     committee), so signing in or finishing a tour no longer writes one.
--   * A new ledger entry records its amount.
--   * A treasurer reads the history of the ledger they already keep.
--   * audit_names() gives names for the people in entries the reader may see.

alter table public.audit_log
  add column if not exists parent_type text,
  add column if not exists parent_id uuid;

create index if not exists idx_audit_log_entity_time on public.audit_log (entity_id, created_at desc);
create index if not exists idx_audit_log_parent_time on public.audit_log (parent_id, created_at desc) where parent_id is not null;

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_row jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) - 'session_code_hash' end;
  old_row jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) - 'session_code_hash' end;
  row_data jsonb := coalesce(new_row, old_row);
  changed jsonb := '{}'::jsonb;
  k text;
  v_committee uuid;
  v_subject uuid;
  v_action text;
  v_entity uuid;
  v_parent_type text;
  v_parent uuid;
  v_title text;
  p_title text;
  p_committee uuid;
begin
  -- Only what changed, minus bookkeeping columns.
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(new_row) loop
      if k not in ('updated_at', 'created_at')
        and (tg_table_name <> 'profiles' or k in ('role', 'position', 'platform_role', 'membership_status', 'committee_id'))
        and (old_row -> k) is distinct from (new_row -> k) then
        changed := changed || jsonb_build_object(k, jsonb_build_object('from', old_row -> k, 'to', new_row -> k));
      end if;
    end loop;
    if changed = '{}'::jsonb then
      return null;
    end if;
  end if;

  v_action := case
    when tg_op = 'INSERT' then 'create'
    when tg_op = 'DELETE' then 'delete'
    when changed ? 'status' then 'status:' || coalesce(new_row ->> 'status', 'null')
    else 'update'
  end;

  -- The record this row hangs from.
  if row_data ? 'meeting_id' then
    v_parent_type := 'meeting';
    v_parent := nullif(row_data ->> 'meeting_id', '')::uuid;
    select m.title, m.committee_id into p_title, p_committee from public.meetings m where m.id = v_parent;
  elsif row_data ? 'activity_id' then
    v_parent_type := 'activity';
    v_parent := nullif(row_data ->> 'activity_id', '')::uuid;
    select a.title, a.committee_id into p_title, p_committee from public.activities a where a.id = v_parent;
  elsif row_data ? 'report_id' then
    v_parent_type := 'awareness_report';
    v_parent := nullif(row_data ->> 'report_id', '')::uuid;
    select c.title, r.committee_id into p_title, p_committee
    from public.awareness_reports r left join public.awareness_cycles c on c.id = r.cycle_id where r.id = v_parent;
  elsif row_data ? 'entry_id' then
    v_parent_type := 'awareness_entry';
    v_parent := nullif(row_data ->> 'entry_id', '')::uuid;
    select e.title, e.committee_id into p_title, p_committee from public.awareness_entries e where e.id = v_parent;
  elsif tg_table_name = 'documents' then
    v_parent_type := row_data ->> 'entity_type';
    v_parent := nullif(row_data ->> 'entity_id', '')::uuid;
  elsif tg_table_name = 'awareness_reports' then
    select c.title into p_title from public.awareness_cycles c where c.id = nullif(row_data ->> 'cycle_id', '')::uuid;
  end if;

  v_committee := coalesce(nullif(row_data ->> 'committee_id', '')::uuid, p_committee);
  if tg_table_name = 'committees' then
    v_committee := nullif(row_data ->> 'id', '')::uuid;
  end if;

  -- Whose record it is, so a member can read the history of their own logs.
  v_subject := coalesce(
    nullif(row_data ->> 'member_id', '')::uuid,
    nullif(row_data ->> 'recipient_id', '')::uuid,
    nullif(row_data ->> 'user_id', '')::uuid,
    nullif(row_data ->> 'profile_id', '')::uuid,
    nullif(row_data ->> 'owner_id', '')::uuid,
    nullif(row_data ->> 'created_by', '')::uuid,
    case when tg_table_name = 'profiles' then nullif(row_data ->> 'id', '')::uuid end
  );
  v_entity := nullif(row_data ->> 'id', '')::uuid;
  v_title := coalesce(
    nullif(row_data ->> 'title', ''), nullif(row_data ->> 'name', ''), nullif(row_data ->> 'full_name', ''),
    nullif(row_data ->> 'email', ''), nullif(row_data ->> 'note', ''), nullif(row_data ->> 'campaign', ''), p_title
  );

  insert into public.audit_log (actor_id, committee_id, action, entity_type, entity_id, parent_type, parent_id, subject_id, source, meta)
  values (
    auth.uid(),
    v_committee,
    v_action,
    tg_table_name,
    v_entity,
    v_parent_type,
    v_parent,
    v_subject,
    case when auth.uid() is null then 'system' else 'db' end,
    jsonb_build_object('title', v_title) || case
      when tg_op = 'UPDATE' then jsonb_build_object('changes', changed)
      when tg_op = 'DELETE' then jsonb_build_object('before', old_row - 'created_at' - 'updated_at')
      when tg_table_name = 'finance_entries' then jsonb_build_object('amount', row_data -> 'amount', 'currency', row_data -> 'currency', 'entry_type', row_data -> 'entry_type')
      else '{}'::jsonb
    end
  );
  return null;
end;
$$;

revoke all on function public.audit_row_change() from public, anon, authenticated;

-- As before, plus: the treasurer and the ledger (its entries and their receipts).
drop policy if exists "audit log read" on public.audit_log;
create policy "audit log read"
on public.audit_log for select
to authenticated
using (
  (select public.is_sc_officer())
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

-- Names only, and only for people who are in an entry the caller may read. Most
-- people cannot read other profiles, so without this a member would see that
-- "someone" sent their log to IOU.
create or replace function public.audit_names(p_ids uuid[])
returns table (id uuid, full_name text, is_officer boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.platform_role = 'officer'
  from public.profiles p
  where p.id = any (p_ids[1:500])
    and (
      p.id = (select auth.uid())
      or (select public.is_sc_officer())
      or ((select public.is_committee_admin()) and p.committee_id = (select public.current_user_committee_id()))
      or exists (
        select 1 from public.audit_log a
        where (a.actor_id = p.id or a.subject_id = p.id)
          and (
            a.subject_id = (select auth.uid())
            or a.actor_id = (select auth.uid())
            or (
              a.committee_id = (select public.current_user_committee_id())
              and (
                (select public.is_committee_admin())
                or ((a.entity_type = 'finance_entries' or a.parent_type = 'finance_entry') and (select public.is_committee_treasurer()))
              )
            )
          )
      )
    );
$$;

revoke all on function public.audit_names(uuid[]) from public, anon;
grant execute on function public.audit_names(uuid[]) to authenticated, service_role;
