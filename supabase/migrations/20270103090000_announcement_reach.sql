-- Announcements that ask for something back, and show who has opened and answered them.
-- Also: devices that want phone alerts. Every change goes through the functions below.

-- ── What a message asks for ──────────────────────────────────────────────────
alter table public.announcements
  add column audience text not null default 'everyone' check (audience in ('everyone', 'leads', 'committees')),
  add column committee_ids uuid[] not null default '{}',
  -- none: news. confirm: "I've read it". coming: yes, maybe or no. answer: a written reply.
  add column ask text not null default 'none' check (ask in ('none', 'confirm', 'coming', 'answer')),
  add column urgent boolean not null default false,
  add column happens_at timestamptz,
  add column link text check (link ~ '^https://' and length(link) <= 500),
  add column reply_by date,
  add column withdrawn_at timestamptz;

-- Who it was sent to, on the day it was sent, and what each of them did.
create table public.announcement_recipients (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  committee_id uuid references public.committees (id) on delete set null,
  opened_at timestamptz,
  reply text check (reply in ('yes', 'maybe', 'no', 'read', 'answered')),
  note text check (length(note) <= 1000),
  replied_at timestamptz,
  reminded_at timestamptz,
  reminders int not null default 0,
  primary key (announcement_id, profile_id)
);
create index announcement_recipients_profile_idx on public.announcement_recipients (profile_id);
create index announcement_recipients_committee_idx on public.announcement_recipients (committee_id);
alter table public.announcement_recipients enable row level security;
revoke all on public.announcement_recipients from public, anon, authenticated;
grant select on public.announcement_recipients to authenticated;
create policy "recipients read" on public.announcement_recipients for select to authenticated using (
  profile_id = (select auth.uid())
  or (select public.is_sc_officer())
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_active_member()) and (select public.is_committee_admin()))
);

/** Is this message meant for the person signed in, or theirs to look after? */
create or replace function public.can_read_announcement(a public.announcements)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_sc_officer() or (
    a.published_at <= now() and a.withdrawn_at is null and public.is_active_member() and (
      exists (select 1 from public.announcement_recipients r where r.announcement_id = a.id and r.profile_id = auth.uid())
      or case
        when a.scope = 'committee' then a.committee_id = public.current_user_committee_id()
        when a.audience = 'everyone' then true
        when a.audience = 'committees' then public.current_user_committee_id() = any (a.committee_ids)
        else public.is_committee_admin()
      end
    )
  )
$$;
revoke all on function public.can_read_announcement(public.announcements) from public, anon;
grant execute on function public.can_read_announcement(public.announcements) to authenticated;

drop policy "committee admins manage committee announcements" on public.announcements;
drop policy "officers manage announcements" on public.announcements;
drop policy "read published announcements" on public.announcements;
create policy "announcements read" on public.announcements for select to authenticated using (public.can_read_announcement(announcements));
revoke insert, update, delete, truncate on public.announcements from anon, authenticated;

-- ── Telling people ───────────────────────────────────────────────────────────
-- Internal. Respects each person's settings, except that an urgent message always arrives.
create or replace function public.deliver_announcement(p_id uuid, p_people uuid[], p_title text, p_body text)
returns uuid[] language plpgsql security definer set search_path = public as $$
declare a public.announcements; v_href text := '/announcements/' || p_id; v_daily timestamptz := date_trunc('day', now()) + interval '8 hours'; v_emails uuid[];
begin
  select * into a from public.announcements where id = p_id;
  if v_daily <= now() then v_daily := v_daily + interval '1 day'; end if;
  insert into public.notifications (committee_id, recipient_id, type, title, body, href, category, priority, actor_id)
  select p.committee_id, p.id, 'announcement.published', p_title, p_body, v_href, 'announcements', case when a.urgent then 'high' else 'normal' end, auth.uid()
  from public.profiles p left join public.notification_preferences np on np.user_id = p.id and np.category = 'announcements'
  where p.id = any (p_people) and (a.urgent or coalesce(np.in_app, true));
  with queued as (
    insert into public.email_events (committee_id, recipient_id, to_email, subject, template, payload, status, scheduled_for)
    select p.committee_id, p.id, p.email, 'SCOS: ' || p_title, 'notification',
      jsonb_build_object('title', p_title, 'body', p_body, 'href', v_href, 'category', 'announcements'), 'queued',
      case when coalesce(np.email, 'instant') = 'daily' and not a.urgent then v_daily else now() end
    from public.profiles p left join public.notification_preferences np on np.user_id = p.id and np.category = 'announcements'
    where p.id = any (p_people) and p.email is not null and (a.urgent or coalesce(np.email, 'instant') <> 'off')
    returning id, scheduled_for
  ) select array_agg(id) filter (where scheduled_for <= now()) into v_emails from queued;
  return coalesce(v_emails, '{}');
end $$;
revoke all on function public.deliver_announcement(uuid, uuid[], text, text) from public, anon, authenticated;

create or replace function public.announcement_line(a public.announcements)
returns text language sql immutable set search_path = public as $$
  select case a.ask
    when 'coming' then 'Can you come? Say yes, maybe or no.'
    when 'confirm' then 'Open it and confirm you have read it.'
    when 'answer' then 'Your answer is needed.'
    else left(regexp_replace(a.body, '\s+', ' ', 'g'), 140)
  end
$$;

create or replace function public.send_announcement(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_officer boolean := public.is_sc_officer();
  v_global boolean := p ->> 'scope' = 'global';
  v_committee uuid := public.current_user_committee_id();
  v_ids uuid[] := array(select value::uuid from jsonb_array_elements_text(coalesce(p -> 'committee_ids', '[]'::jsonb)));
  a public.announcements; v_people uuid[]; v_emails uuid[];
begin
  if v_global and not v_officer then raise exception 'Only an SC Officer can write to every committee.' using errcode = '42501'; end if;
  if not v_global and (v_committee is null or not (public.is_active_member() and public.is_committee_admin())) then
    raise exception 'Only the chair or secretary can write to the committee.' using errcode = '42501';
  end if;
  if length(trim(p ->> 'title')) not between 3 and 160 or p ->> 'title' is null then raise exception 'Give it a headline of 3 to 160 letters.' using errcode = 'P0001'; end if;
  if length(trim(p ->> 'body')) not between 10 and 6000 or p ->> 'body' is null then raise exception 'Write a message of 10 to 6,000 letters.' using errcode = 'P0001'; end if;
  if v_global and p ->> 'audience' = 'committees' and cardinality(v_ids) = 0 then raise exception 'Choose at least one committee.' using errcode = 'P0001'; end if;
  if p ->> 'ask' = 'coming' and nullif(p ->> 'happens_at', '') is null then raise exception 'Say when it is, so people know if they can come.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'happens_at', '')::timestamptz < now() then raise exception 'That time has passed.' using errcode = 'P0001'; end if;
  if nullif(p ->> 'reply_by', '')::date < current_date then raise exception 'The day to reply by has passed.' using errcode = 'P0001'; end if;

  insert into public.announcements (scope, committee_id, title, body, created_by, published_at, audience, committee_ids, ask, urgent, happens_at, link, reply_by)
  values (
    case when v_global then 'global' else 'committee' end, case when v_global then null else v_committee end, trim(p ->> 'title'), trim(p ->> 'body'), auth.uid(), now(),
    case when v_global then coalesce(p ->> 'audience', 'everyone') else 'everyone' end, case when v_global and p ->> 'audience' = 'committees' then v_ids else '{}' end,
    coalesce(p ->> 'ask', 'none'), coalesce((p ->> 'urgent')::boolean, false),
    nullif(p ->> 'happens_at', '')::timestamptz, nullif(p ->> 'link', ''), case when coalesce(p ->> 'ask', 'none') <> 'none' then nullif(p ->> 'reply_by', '')::date end
  ) returning * into a;

  with sent as (
    insert into public.announcement_recipients (announcement_id, profile_id, committee_id)
    select a.id, q.id, q.committee_id from public.profiles q
    where q.membership_status = 'active' and q.id <> auth.uid() and case
      when not v_global then q.committee_id = v_committee
      when a.audience = 'everyone' then true
      when a.audience = 'committees' then q.committee_id = any (v_ids)
      else q.role in ('chair', 'secretary') and q.committee_id is not null end
    returning profile_id
  ) select array_agg(profile_id) into v_people from sent;
  if v_people is null then raise exception 'Nobody has joined there yet, so there is no one to tell.' using errcode = 'P0001'; end if;
  v_emails := public.deliver_announcement(a.id, v_people, case when a.urgent then 'Urgent: ' else '' end || a.title, public.announcement_line(a));
  return jsonb_build_object('id', a.id, 'people', cardinality(v_people), 'emails', to_jsonb(v_emails));
end $$;

-- Opening the message is what counts as seen: being sent it does not.
create or replace function public.open_announcement(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.announcements;
begin
  select * into a from public.announcements where id = p_id;
  if a.id is null or not public.can_read_announcement(a) then raise exception 'Not found.' using errcode = '42501'; end if;
  update public.announcement_recipients set opened_at = now() where announcement_id = p_id and profile_id = auth.uid() and opened_at is null;
  -- Someone who joined after it was sent.
  if not found and a.created_by is distinct from auth.uid() and public.is_active_member() and not public.is_sc_officer() then
    insert into public.announcement_recipients (announcement_id, profile_id, committee_id, opened_at) values (p_id, auth.uid(), public.current_user_committee_id(), now()) on conflict do nothing;
  end if;
  update public.notifications set read_at = now() where recipient_id = auth.uid() and read_at is null and href = '/announcements/' || p_id;
end $$;

create or replace function public.reply_announcement(p_id uuid, p_reply text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.announcements; v_note text := nullif(trim(p_note), '');
begin
  perform public.open_announcement(p_id);
  select * into a from public.announcements where id = p_id;
  if a.withdrawn_at is not null then raise exception 'This message was withdrawn.' using errcode = 'P0001'; end if;
  if a.ask = 'coming' and a.happens_at < now() then raise exception 'This has already started, so replies are closed.' using errcode = 'P0001'; end if;
  if p_reply is null or not (case a.ask when 'coming' then p_reply in ('yes', 'maybe', 'no') when 'confirm' then p_reply = 'read' when 'answer' then p_reply = 'answered' else false end) then
    raise exception 'Pick one of the answers.' using errcode = 'P0001';
  end if;
  if a.ask = 'answer' and v_note is null then raise exception 'Write your answer first.' using errcode = 'P0001'; end if;
  if length(v_note) > 1000 then raise exception 'Keep it under 1,000 letters.' using errcode = 'P0001'; end if;
  update public.announcement_recipients set reply = p_reply, note = v_note, replied_at = now() where announcement_id = p_id and profile_id = auth.uid();
  if not found then raise exception 'This message was not sent to you.' using errcode = 'P0001'; end if;
end $$;

-- Internal: who is still to act. News waits to be opened; anything else waits for a reply.
create or replace function public.announcement_waiting(p_id uuid, p_committee uuid)
returns uuid[] language sql stable security definer set search_path = public as $$
  select array_agg(r.profile_id) from public.announcement_recipients r
  join public.announcements a on a.id = r.announcement_id join public.profiles p on p.id = r.profile_id
  where r.announcement_id = p_id and p.membership_status = 'active' and (p_committee is null or r.committee_id = p_committee)
    and case when a.ask = 'none' then r.opened_at is null else r.replied_at is null end
    and (r.reminded_at is null or r.reminded_at < now() - interval '12 hours')
$$;
revoke all on function public.announcement_waiting(uuid, uuid) from public, anon, authenticated;

create or replace function public.remind_announcement(p_id uuid, p_committee uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.announcements; v_committee uuid := p_committee; v_people uuid[]; v_emails uuid[];
begin
  select * into a from public.announcements where id = p_id;
  if not public.is_sc_officer() then
    -- A chair or secretary chases their own committee, whoever wrote the message.
    if a.id is null or not public.can_read_announcement(a) or not (public.is_active_member() and public.is_committee_admin()) then raise exception 'Not yours to send.' using errcode = '42501'; end if;
    v_committee := public.current_user_committee_id();
  end if;
  if a.id is null or a.withdrawn_at is not null then raise exception 'This message was withdrawn.' using errcode = 'P0001'; end if;
  if a.happens_at < now() then raise exception 'It has already started, so there is nothing to remind people about.' using errcode = 'P0001'; end if;
  v_people := public.announcement_waiting(p_id, v_committee);
  v_people := array_remove(v_people, auth.uid());
  if coalesce(cardinality(v_people), 0) = 0 then raise exception 'Everyone left was reminded in the last 12 hours, or nobody is left.' using errcode = 'P0001'; end if;
  update public.announcement_recipients set reminded_at = now(), reminders = reminders + 1 where announcement_id = p_id and profile_id = any (v_people);
  v_emails := public.deliver_announcement(p_id, v_people, 'Reminder: ' || a.title, public.announcement_line(a));
  insert into public.audit_log (actor_id, committee_id, action, entity_type, entity_id, source, meta)
  values (auth.uid(), coalesce(v_committee, a.committee_id), 'announcement.remind', 'announcements', p_id, 'db', jsonb_build_object('title', a.title, 'people', cardinality(v_people)));
  return jsonb_build_object('people', cardinality(v_people), 'emails', to_jsonb(v_emails));
end $$;

-- One reminder SCOS sends by itself: the day before a reply is due, or a day after an urgent message.
create or replace function public.remind_due_announcements()
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.announcements; v_people uuid[]; v_emails uuid[] := '{}'; v_total int := 0;
begin
  for a in select * from public.announcements where ask <> 'none' and withdrawn_at is null and published_at > now() - interval '60 days' and (happens_at is null or happens_at > now())
    and (reply_by between current_date and current_date + 1 or (urgent and published_at < now() - interval '20 hours') or (reply_by is null and happens_at < now() + interval '2 days' and published_at < now() - interval '20 hours'))
  loop
    select array_agg(x) into v_people from unnest(public.announcement_waiting(a.id, null)) x
      where exists (select 1 from public.announcement_recipients r where r.announcement_id = a.id and r.profile_id = x and r.reminders = 0);
    continue when v_people is null;
    update public.announcement_recipients set reminded_at = now(), reminders = reminders + 1 where announcement_id = a.id and profile_id = any (v_people);
    v_emails := v_emails || public.deliver_announcement(a.id, v_people, 'Reminder: ' || a.title, public.announcement_line(a));
    v_total := v_total + cardinality(v_people);
  end loop;
  return jsonb_build_object('people', v_total, 'emails', to_jsonb(v_emails));
end $$;

create or replace function public.withdraw_announcement(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.announcements;
begin
  select * into a from public.announcements where id = p_id for update;
  if a.id is null or not (case when a.scope = 'global' then public.is_sc_officer()
    else a.committee_id is not distinct from public.current_user_committee_id() and public.is_active_member() and public.is_committee_admin() end) then raise exception 'Not yours to withdraw.' using errcode = '42501'; end if;
  update public.announcements set withdrawn_at = now() where id = p_id and withdrawn_at is null;
  delete from public.notifications where href = '/announcements/' || p_id and read_at is null;
end $$;

-- ── Reach ────────────────────────────────────────────────────────────────────
-- These run as the person asking, so the read rule above decides the rows: officers count everyone, a chair their own committee.
create or replace function public.announcement_reach()
returns table (announcement_id uuid, sent bigint, opened bigint, replied bigint, yes bigint, maybe bigint, no bigint)
language sql stable set search_path = public as $$
  select r.announcement_id, count(*), count(r.opened_at), count(r.replied_at),
    count(*) filter (where r.reply = 'yes'), count(*) filter (where r.reply = 'maybe'), count(*) filter (where r.reply = 'no')
  from public.announcement_recipients r where r.announcement_id in (select a.id from public.announcements a order by a.published_at desc limit 60)
  group by 1
$$;
create or replace function public.announcement_reach_by_committee(p_id uuid)
returns table (committee_id uuid, name text, sent bigint, opened bigint, replied bigint, yes bigint, maybe bigint, no bigint, opened_in_a_day bigint)
language sql stable set search_path = public as $$
  select r.committee_id, coalesce(c.name, 'No committee'), count(*), count(r.opened_at), count(r.replied_at),
    count(*) filter (where r.reply = 'yes'), count(*) filter (where r.reply = 'maybe'), count(*) filter (where r.reply = 'no'),
    count(*) filter (where r.opened_at < a.published_at + interval '1 day')
  from public.announcement_recipients r join public.announcements a on a.id = r.announcement_id left join public.committees c on c.id = r.committee_id
  where r.announcement_id = p_id group by 1, 2
$$;
/** How well each committee keeps up with the officers' messages. */
create or replace function public.committee_reach(p_days int default 90)
returns table (committee_id uuid, name text, sent bigint, opened bigint, asked bigint, replied bigint)
language sql stable set search_path = public as $$
  select r.committee_id, coalesce(c.name, 'No committee'), count(*), count(r.opened_at), count(*) filter (where a.ask <> 'none'), count(r.replied_at)
  from public.announcement_recipients r join public.announcements a on a.id = r.announcement_id left join public.committees c on c.id = r.committee_id
  where a.scope = 'global' and a.withdrawn_at is null and a.published_at > now() - make_interval(days => least(p_days, 400)) group by 1, 2
$$;

-- ── Phone alerts ─────────────────────────────────────────────────────────────
create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  -- SCOS's server posts to this address, so only the browsers' own push services are allowed.
  endpoint text not null unique check (length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'),
  p256dh text not null check (length(p256dh) between 60 and 120),
  auth text not null check (length(auth) between 16 and 40),
  created_at timestamptz not null default now()
);
create index push_devices_profile_idx on public.push_devices (profile_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from public, anon, authenticated;

create or replace function public.save_push_device(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_active_member() or public.is_sc_officer()) then raise exception 'Join a committee first.' using errcode = '42501'; end if;
  insert into public.push_devices (profile_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  -- A shared phone belongs to whoever signed in last.
  on conflict (endpoint) do update set profile_id = excluded.profile_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from public.push_devices where id in (select id from public.push_devices where profile_id = auth.uid() order by created_at desc offset 10);
end $$;
create or replace function public.drop_push_device(p_endpoint text)
returns void language sql security definer set search_path = public as $$ delete from public.push_devices where endpoint = p_endpoint and profile_id = auth.uid() $$;

alter table public.notifications add column pushed_at timestamptz;
create index notifications_to_push_idx on public.notifications (created_at) where pushed_at is null;

-- Service only. Hands each fresh notification out once, however many senders ask at the same time.
create or replace function public.claim_pushes(p_limit int default 200)
returns table (device uuid, endpoint text, p256dh text, auth text, title text, body text, href text, tag uuid, unread bigint)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with fresh as (
    select n.id from public.notifications n where n.pushed_at is null and n.read_at is null and n.created_at > now() - interval '1 hour'
      and exists (select 1 from public.push_devices d where d.profile_id = n.recipient_id)
    order by n.created_at limit p_limit for update skip locked
  ), mine as (
    update public.notifications n set pushed_at = now() from fresh where n.id = fresh.id returning n.*
  )
  select d.id, d.endpoint, d.p256dh, d.auth, m.title, m.body, m.href, m.id,
    (select count(*) from public.notifications u where u.recipient_id = m.recipient_id and u.read_at is null)
  from mine m join public.push_devices d on d.profile_id = m.recipient_id;
end $$;

do $$ declare f text; begin
  foreach f in array array['send_announcement(jsonb)', 'open_announcement(uuid)', 'reply_announcement(uuid, text, text)', 'remind_announcement(uuid, uuid)', 'withdraw_announcement(uuid)',
    'announcement_reach()', 'announcement_reach_by_committee(uuid)', 'committee_reach(int)', 'save_push_device(text, text, text)', 'drop_push_device(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['remind_due_announcements()', 'claim_pushes(int)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f); execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on function public.announcement_line(public.announcements) from public, anon, authenticated;

-- An invitation someone said yes to belongs in their own calendar.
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
  union all
  select a.id, 'announcement', a.title, a.body, a.happens_at, null, null, a.link, a.withdrawn_at is not null
  from me join public.announcement_recipients r on r.profile_id = me.id and r.reply = 'yes' join public.announcements a on a.id = r.announcement_id
  where a.happens_at > now() - interval '90 days'
$$;
