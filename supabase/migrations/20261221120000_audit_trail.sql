-- Audit trail: every change to a governed record is written to audit_log by the
-- database itself, so nothing the app forgets (or a direct API call) escapes it.
--
--   * One generic trigger, attached to each governed table that exists.
--   * Updates record only the columns that changed (before → after).
--   * audit_log is append-only: no role may update or delete a row.
--   * Officers read everything; chairs/secretaries read their committee;
--     members read entries about their own records (subject_id).

alter table public.audit_log
  -- No foreign key: an audit row must never block the change it records.
  add column if not exists subject_id uuid,
  add column if not exists source text not null default 'app';

create index if not exists idx_audit_log_subject on public.audit_log (subject_id, created_at desc);
create index if not exists idx_audit_log_created on public.audit_log (created_at desc);

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_row jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  old_row jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  row_data jsonb := coalesce(new_row, old_row);
  changed jsonb := '{}'::jsonb;
  k text;
  v_committee uuid;
  v_subject uuid;
  v_action text;
  v_entity uuid;
begin
  -- Only what changed, minus bookkeeping columns.
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(new_row) loop
      if k not in ('updated_at', 'created_at') and (old_row -> k) is distinct from (new_row -> k) then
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

  -- Which committee the record belongs to, directly or through its parent.
  v_committee := nullif(row_data ->> 'committee_id', '')::uuid;
  if v_committee is null and row_data ? 'meeting_id' then
    select m.committee_id into v_committee from public.meetings m where m.id = (row_data ->> 'meeting_id')::uuid;
  end if;
  if v_committee is null and row_data ? 'activity_id' then
    select a.committee_id into v_committee from public.activities a where a.id = (row_data ->> 'activity_id')::uuid;
  end if;

  -- Whose record it is, so a member can read the history of their own logs.
  v_subject := coalesce(
    nullif(row_data ->> 'member_id', '')::uuid,
    nullif(row_data ->> 'recipient_id', '')::uuid,
    nullif(row_data ->> 'user_id', '')::uuid,
    nullif(row_data ->> 'owner_id', '')::uuid,
    nullif(row_data ->> 'created_by', '')::uuid,
    case when tg_table_name = 'profiles' then nullif(row_data ->> 'id', '')::uuid end
  );
  v_entity := nullif(row_data ->> 'id', '')::uuid;

  insert into public.audit_log (actor_id, committee_id, action, entity_type, entity_id, subject_id, source, meta)
  values (
    auth.uid(),
    v_committee,
    v_action,
    tg_table_name,
    v_entity,
    v_subject,
    case when auth.uid() is null then 'system' else 'db' end,
    case
      when tg_op = 'UPDATE' then jsonb_build_object('changes', changed)
      when tg_op = 'INSERT' then jsonb_build_object('title', coalesce(row_data ->> 'title', row_data ->> 'name', row_data ->> 'full_name', row_data ->> 'email'))
      else jsonb_build_object('before', old_row - 'created_at' - 'updated_at')
    end
  );
  return null;
end;
$$;

revoke all on function public.audit_row_change() from public, anon, authenticated;

-- Attach to every governed table that exists in this database.
do $$
declare
  t text;
  governed text[] := array[
    'activities', 'activity_participants', 'activity_media', 'attendance', 'meetings', 'meeting_minutes',
    'finance_entries', 'awareness_reports', 'awareness_cycles', 'committee_roster', 'membership_requests',
    'committee_invites', 'officer_invites', 'events', 'announcements', 'committee_assets', 'planning_items',
    'committees'
  ];
begin
  foreach t in array governed loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_audit_%1$s on public.%1$I', t);
      execute format(
        'create trigger trg_audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.audit_row_change()',
        t
      );
    end if;
  end loop;
end
$$;

-- Profiles: only governance columns (role, position, platform role, membership), not every edit of a bio.
drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles
after update of role, position, platform_role, membership_status, committee_id on public.profiles
for each row execute function public.audit_row_change();

-- Append-only.
revoke update, delete, truncate on public.audit_log from anon, authenticated;

drop policy if exists "audit log read" on public.audit_log;
create policy "audit log read"
on public.audit_log for select
to authenticated
using (
  public.is_sc_officer()
  or (
    committee_id is not null
    and committee_id = public.current_user_committee_id()
    and public.is_committee_admin()
  )
  or subject_id = auth.uid()
  or actor_id = auth.uid()
);

drop policy if exists "audit log no update" on public.audit_log;
drop policy if exists "audit log no delete" on public.audit_log;

-- App-recorded events (exports, downloads, sign-ins) are always the actor's own,
-- and always attributed to them; source can't claim to be the database.
drop policy if exists "audit log insert own actions" on public.audit_log;
create policy "audit log insert own actions"
on public.audit_log for insert
to authenticated
with check (
  actor_id = auth.uid()
  and source = 'app'
  and (
    public.is_sc_officer()
    or committee_id is null
    or committee_id = public.current_user_committee_id()
  )
);
