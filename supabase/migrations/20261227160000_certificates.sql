-- Certificates anyone can check.
--
-- A certificate states the hours in a member's logs that are marked as reviewed
-- by IOU, for their committee's current semester. The database works the figure
-- out, so nobody can type one in. Each has a random 12-character code (60 bits),
-- which the public page /verify looks up through check_certificate().

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{12}$'),
  member_id uuid references public.profiles (id) on delete set null,
  committee_id uuid references public.committees (id) on delete set null,
  -- As printed. Later changes to the profile or committee do not rewrite it.
  member_name text not null,
  committee_name text not null,
  period_start date not null,
  period_end date not null,
  minutes integer not null check (minutes > 0),
  logs integer not null check (logs > 0),
  issued_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  withdrawn_by uuid references public.profiles (id) on delete set null,
  withdrawn_reason text check (char_length(withdrawn_reason) <= 500)
);
create index certificates_member_idx on public.certificates (member_id, period_start, issued_at desc);
create index certificates_committee_idx on public.certificates (committee_id, issued_at desc);

alter table public.certificates enable row level security;
revoke all on public.certificates from public, anon, authenticated;
grant select on public.certificates to authenticated;

-- Reading only. Every write goes through the functions below.
create policy "certificates read" on public.certificates for select to authenticated
using (
  member_id = (select auth.uid())
  or (select public.is_sc_officer())
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
);

create trigger trg_audit_certificates
after insert or update or delete on public.certificates
for each row execute function public.audit_row_change();

/** Hours marked as reviewed by IOU, for one member in one committee and period. */
create or replace function public.reviewed_service(p_member uuid, p_committee uuid, p_from date, p_to date)
returns table (minutes integer, logs integer)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(ap.claimed_minutes), 0)::int, count(*)::int
  from public.activity_participants ap
  join public.activities a on a.id = ap.activity_id
  where ap.member_id = p_member
    and a.committee_id = p_committee
    and a.lifecycle_status = 'iou_reviewed'
    and a.date between p_from and p_to
    and ap.claimed_minutes > 0
$$;
revoke all on function public.reviewed_service(uuid, uuid, date, date) from public, anon, authenticated;

/**
 * The signed-in member's certificate for the current semester. The same one comes
 * back until something printed on it changes. One that was withdrawn is not simply
 * handed out again: the record has to change first, or a chair or officer restores it.
 */
create or replace function public.issue_certificate()
returns public.certificates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_name text;
  v_committee public.committees;
  v_minutes int;
  v_logs int;
  v_last public.certificates;
  v_code text := '';
  v_bytes bytea;
  k_letters constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
begin
  if v_me is null or not public.is_active_member() then
    raise exception 'Only active members can get a certificate.' using errcode = '42501';
  end if;
  -- Two quick clicks must not make two certificates.
  perform pg_advisory_xact_lock(hashtext('certificate:' || v_me::text));

  select p.full_name into v_name from public.profiles p where p.id = v_me;
  select c.* into v_committee from public.profiles p join public.committees c on c.id = p.committee_id where p.id = v_me;
  if v_committee.semester_start is null or v_committee.semester_end is null then
    raise exception 'no_semester' using errcode = 'P0001';
  end if;

  select r.minutes, r.logs into v_minutes, v_logs
  from public.reviewed_service(v_me, v_committee.id, v_committee.semester_start, v_committee.semester_end) r;
  if v_minutes <= 0 then
    raise exception 'no_reviewed_hours' using errcode = 'P0001';
  end if;

  select c.* into v_last from public.certificates c
  where c.member_id = v_me and c.committee_id = v_committee.id
    and c.period_start = v_committee.semester_start and c.period_end = v_committee.semester_end
  order by c.issued_at desc limit 1;
  if v_last.id is not null
    and v_last.minutes = v_minutes and v_last.logs = v_logs
    and v_last.member_name = v_name and v_last.committee_name = v_committee.name then
    if v_last.withdrawn_at is not null then
      raise exception 'withdrawn' using errcode = 'P0001';
    end if;
    return v_last;
  end if;

  v_bytes := extensions.gen_random_bytes(12);
  for i in 0..11 loop
    v_code := v_code || substr(k_letters, (get_byte(v_bytes, i) & 31) + 1, 1);
  end loop;

  insert into public.certificates (code, member_id, committee_id, member_name, committee_name, period_start, period_end, minutes, logs)
  values (v_code, v_me, v_committee.id, v_name, v_committee.name, v_committee.semester_start, v_committee.semester_end, v_minutes, v_logs)
  returning * into v_last;
  return v_last;
end;
$$;
revoke all on function public.issue_certificate() from public, anon;
grant execute on function public.issue_certificate() to authenticated;

/**
 * What anyone holding a code may see: what is printed on the certificate, and
 * whether it still stands. Never the reason it was withdrawn, or who did it.
 */
create or replace function public.check_certificate(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.certificates;
  v_now int;
begin
  select c.* into v from public.certificates c where c.code = p_code;
  if v.id is null then
    return null;
  end if;
  -- Hours that have since been taken off the record no longer back it.
  if v.member_id is not null and v.committee_id is not null then
    select r.minutes into v_now from public.reviewed_service(v.member_id, v.committee_id, v.period_start, v.period_end) r;
  else
    v_now := v.minutes;
  end if;
  return jsonb_build_object(
    'standing', case when v.withdrawn_at is not null then 'withdrawn' when v_now < v.minutes then 'changed' else 'valid' end,
    'member_name', v.member_name,
    'committee_name', v.committee_name,
    'period_start', v.period_start,
    'period_end', v.period_end,
    'minutes', v.minutes,
    'issued_at', v.issued_at,
    'withdrawn_at', v.withdrawn_at,
    'newer', exists (
      select 1 from public.certificates n
      where n.member_id = v.member_id and n.committee_id = v.committee_id and n.period_start = v.period_start and n.period_end = v.period_end
        and n.issued_at > v.issued_at and n.withdrawn_at is null
    )
  );
end;
$$;
revoke all on function public.check_certificate(text) from public;
grant execute on function public.check_certificate(text) to anon, authenticated;

/** Withdraw (with a reason) or restore. Officers: any. Chairs and secretaries: their own committee's. */
create or replace function public.set_certificate_withdrawn(p_id uuid, p_withdrawn boolean, p_reason text default null)
returns public.certificates
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.certificates;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if auth.uid() is null or not public.is_active_member() then
    raise exception 'You cannot change this certificate.' using errcode = '42501';
  end if;
  select c.* into v from public.certificates c where c.id = p_id for update;
  -- The same answer for "not there" and "not yours".
  if v.id is null or not (
    public.is_sc_officer()
    or (public.is_committee_admin() and v.committee_id is not null and v.committee_id = public.current_user_committee_id())
  ) then
    raise exception 'You cannot change this certificate.' using errcode = '42501';
  end if;
  if p_withdrawn and (v_reason is null or char_length(v_reason) < 3) then
    raise exception 'Say why it is being withdrawn.' using errcode = 'P0001';
  end if;
  if p_withdrawn = (v.withdrawn_at is not null) then
    return v;
  end if;
  update public.certificates set
    withdrawn_at = case when p_withdrawn then now() end,
    withdrawn_by = case when p_withdrawn then auth.uid() end,
    withdrawn_reason = case when p_withdrawn then left(v_reason, 500) end
  where id = p_id returning * into v;
  return v;
end;
$$;
revoke all on function public.set_certificate_withdrawn(uuid, boolean, text) from public, anon;
grant execute on function public.set_certificate_withdrawn(uuid, boolean, text) to authenticated;
