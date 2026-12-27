-- One place to find every file, and a calendar link of your own.

-- Reads as the person asking (security_invoker), so each source keeps its own rule for who may see what.
create or replace view public.document_library with (security_invoker = true) as
  select d.id, 'documents'::text as source, d.committee_id, d.owner_id,
    case d.entity_type
      when 'activity' then 'evidence' when 'finance_entry' then 'receipts' when 'meeting' then 'meetings' when 'event' then 'events'
      when 'awareness_entry' then 'awareness' when 'awareness_report' then 'awareness' when 'awareness_programme' then 'awareness'
      else 'reports' end as folder,
    d.name, d.caption as about, d.mime, d.size_bytes, d.downloadable, d.created_at, d.entity_type, d.entity_id
  from public.documents d
  where d.deleted_at is null
  union all
  select m.id, 'evidence', a.committee_id, m.uploaded_by, 'evidence', a.title, null, m.mime_type, null, true, m.uploaded_at, 'activity', a.id
  from public.activity_media m join public.activities a on a.id = m.activity_id
  union all
  select s.id, 'archive', s.committee_id, s.uploaded_by, 'archive', s.title, s.description, coalesce(s.mime_type, 'application/octet-stream'), s.file_size::bigint, true, s.created_at, 'committee', s.committee_id
  from public.committee_assets s
  where not s.archived;
revoke all on public.document_library from anon;
grant select on public.document_library to authenticated, service_role;

create index if not exists documents_committee_created_idx on public.documents (committee_id, created_at desc) where deleted_at is null;
create index if not exists activity_media_activity_idx on public.activity_media (activity_id);

-- The link is the key, so it is long, only its owner can read it, and it can be replaced.
create table if not exists public.calendar_feeds (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now()
);
alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from anon, authenticated;
grant select on public.calendar_feeds to authenticated;
grant all on public.calendar_feeds to service_role;
drop policy if exists "own calendar feed" on public.calendar_feeds;
create policy "own calendar feed" on public.calendar_feeds for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.set_calendar_feed(p_on boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_token text;
begin
  if auth.uid() is null or not (public.is_active_member() or public.is_sc_officer()) then
    raise exception 'Only active members have a calendar link.';
  end if;
  delete from public.calendar_feeds where user_id = auth.uid();
  if p_on then
    insert into public.calendar_feeds (user_id) values (auth.uid()) returning token into v_token;
  end if;
  return v_token;
end;
$$;
revoke all on function public.set_calendar_feed(boolean) from public, anon;
grant execute on function public.set_calendar_feed(boolean) to authenticated;

-- What one person's calendar link holds. A calendar app asks without signing in, so only the server may call this,
-- and it applies the same rules the person has in SCOS.
create or replace function public.calendar_for(p_token text)
returns table (id uuid, kind text, title text, about text, starts_at timestamptz, ends_at timestamptz, location text, join_url text, cancelled boolean)
language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, p.committee_id from public.calendar_feeds f join public.profiles p on p.id = f.user_id
    where f.token = p_token and length(p_token) = 48 and p.membership_status = 'active'
  )
  select m.id, 'meeting', m.title, m.description, m.scheduled_at, m.ends_at, m.location, m.join_url, m.status = 'cancelled'
  from me join public.meetings m on m.committee_id = me.committee_id
  where m.status <> 'draft' and m.scheduled_at > now() - interval '90 days'
    and (m.visibility = 'committee' or m.created_by = me.id or m.chair_id = me.id or m.secretary_id = me.id
      or exists (select 1 from public.meeting_participants x where x.meeting_id = m.id and x.profile_id = me.id))
    and not exists (select 1 from public.meeting_participants x where x.meeting_id = m.id and x.profile_id = me.id and x.rsvp = 'declined')
  union all
  select e.id, 'event', e.title, e.summary, e.starts_at, e.ends_at, e.location, e.join_url, e.status = 'cancelled'
  from me join public.event_rsvps r on r.profile_id = me.id and r.status = 'going' join public.events e on e.id = r.event_id
  where e.published and e.starts_at > now() - interval '90 days'
$$;
revoke all on function public.calendar_for(text) from public, anon, authenticated;
grant execute on function public.calendar_for(text) to service_role;

-- Officers see a log and its evidence once the committee has sent it to IOU, as they do for documents. Never before.
drop policy if exists "officers read sent logs" on public.activities;
create policy "officers read sent logs" on public.activities for select to authenticated
  using (lifecycle_status in ('submitted_to_iou', 'iou_reviewed') and (select public.is_sc_officer()));
drop policy if exists "officers read sent evidence" on public.activity_media;
create policy "officers read sent evidence" on public.activity_media for select to authenticated
  using ((select public.is_sc_officer()) and exists (
    select 1 from public.activities a where a.id = activity_media.activity_id and a.lifecycle_status in ('submitted_to_iou', 'iou_reviewed')));
