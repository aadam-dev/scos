-- Notifications, fully active.
--
--   * Every notification has a category (logbook, meetings, events, membership,
--     awareness, finance, documents, announcements, account) and a priority.
--   * People choose, per category, in-app on/off and email instant/daily/off.
--     Decisions about your own record, Awareness deadlines and account security cannot be
--     turned off (they are the record, not marketing).
--   * Notifications are created only through notify_event(), which resolves the
--     audience in the database and checks the sender may reach it. Nobody can
--     insert a notification for a stranger through the API.
--   * Each send is audited, and the table is published to Realtime so badges
--     update live.

alter table public.notifications
  add column if not exists category text not null default 'general',
  add column if not exists priority text not null default 'normal',
  add column if not exists actor_id uuid references public.profiles (id) on delete set null;

alter table public.notifications alter column committee_id drop not null;
alter table public.email_events alter column committee_id drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'notifications_priority_check') then
    alter table public.notifications add constraint notifications_priority_check check (priority in ('normal', 'high'));
  end if;
end
$$;

create index if not exists idx_notifications_recipient_unread
  on public.notifications (recipient_id, created_at desc)
  where read_at is null;

create table if not exists public.notification_preferences (
  user_id uuid not null references public.profiles (id) on delete cascade,
  category text not null,
  in_app boolean not null default true,
  email text not null default 'instant' check (email in ('instant', 'daily', 'off')),
  updated_at timestamptz not null default now(),
  primary key (user_id, category)
);

alter table public.notification_preferences enable row level security;

drop policy if exists "notification preferences own" on public.notification_preferences;
create policy "notification preferences own"
on public.notification_preferences for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Inserts only through notify_event().
drop policy if exists "notifications admin insert" on public.notifications;

-- A person may mark their own notifications read, nothing else.
drop policy if exists "notifications own update" on public.notifications;
create policy "notifications own update"
on public.notifications for update
to authenticated
using (recipient_id = auth.uid())
with check (recipient_id = auth.uid());

revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify_event(
  p_audience text,          -- member | admins | committee | treasurer | officers | chairs | everyone
  p_category text,
  p_type text,
  p_title text,
  p_body text,
  p_href text default null,
  p_committee uuid default null,
  p_member uuid default null,
  p_priority text default 'normal',
  p_email_subject text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_committee uuid := public.current_user_committee_id();
  v_officer boolean := public.is_sc_officer();
  v_admin boolean := public.is_committee_admin();
  v_mandatory boolean := p_category in ('record', 'awareness', 'account');
  v_daily timestamptz;
  v_recipients uuid[];
  v_delivered int := 0;
  v_emails uuid[] := '{}';
  r record;
  v_email_id uuid;
begin
  if p_audience not in ('member', 'admins', 'committee', 'treasurer', 'officers', 'chairs', 'everyone') then
    raise exception 'Unknown audience %', p_audience;
  end if;

  -- Who may reach whom. Service calls (cron, auth.uid() is null) and officers may reach anyone.
  if v_actor is not null and not v_officer then
    if p_audience in ('chairs', 'everyone') then
      raise exception 'Only an IOU SC Officer can notify every committee.';
    end if;
    if p_audience in ('member', 'admins', 'committee', 'treasurer')
       and (p_committee is null or p_committee is distinct from v_actor_committee)
       -- An applicant may tell the chair and secretary of the committee they asked to join.
       and not (
         p_audience = 'admins'
         and exists (
           select 1 from public.membership_requests mr
           where mr.user_id = v_actor and mr.committee_id = p_committee and mr.status = 'pending'
         )
       ) then
      raise exception 'You can only notify people in your own committee.';
    end if;
    if p_audience = 'committee' and not v_admin then
      raise exception 'Only a chair or secretary can notify the whole committee.';
    end if;
    if p_audience = 'officers' and not v_admin then
      raise exception 'Only a chair or secretary can notify the IOU SC Officers.';
    end if;
    -- One person: they must belong to your committee, or have applied to it.
    if p_audience = 'member' and not exists (
      select 1 from public.profiles t
      where t.id = p_member
        and (
          t.committee_id = v_actor_committee
          or exists (
            select 1 from public.membership_requests mr
            where mr.user_id = t.id and mr.committee_id = v_actor_committee
          )
        )
    ) then
      raise exception 'You can only notify people in your own committee.';
    end if;
  end if;

  select array_agg(distinct p.id) into v_recipients
  from public.profiles p
  where coalesce(p.membership_status::text, 'active') <> 'suspended'
    and p.id is distinct from v_actor
    and case p_audience
      when 'member' then p.id = p_member
      when 'admins' then p.committee_id = p_committee and p.role in ('chair', 'secretary')
      when 'committee' then p.committee_id = p_committee and coalesce(p.membership_status::text, 'active') = 'active'
      when 'treasurer' then p.committee_id = p_committee and (p.position = 'treasurer' or p.role = 'chair')
      when 'officers' then p.platform_role = 'officer'
      when 'chairs' then p.role = 'chair' and (p_committee is null or p.committee_id = p_committee)
      when 'everyone' then p.membership_status = 'active'
    end;

  if v_recipients is null then
    return jsonb_build_object('delivered', 0, 'emails', '[]'::jsonb);
  end if;

  -- The daily digest goes out at 08:00 Ghana time (UTC).
  v_daily := date_trunc('day', now()) + interval '8 hours';
  if v_daily <= now() then
    v_daily := v_daily + interval '1 day';
  end if;

  for r in
    select p.id, p.email, p.committee_id,
           coalesce(np.in_app, true) as in_app,
           coalesce(np.email, 'instant') as email_pref
    from public.profiles p
    left join public.notification_preferences np on np.user_id = p.id and np.category = p_category
    where p.id = any (v_recipients)
  loop
    if r.in_app or v_mandatory then
      insert into public.notifications (committee_id, recipient_id, type, title, body, href, category, priority, actor_id)
      values (coalesce(p_committee, r.committee_id), r.id, p_type, p_title, p_body, p_href, p_category, p_priority, v_actor);
      v_delivered := v_delivered + 1;
    end if;

    if r.email is not null and (r.email_pref <> 'off' or v_mandatory) then
      insert into public.email_events (committee_id, recipient_id, to_email, subject, template, payload, status, scheduled_for)
      values (
        coalesce(p_committee, r.committee_id),
        r.id,
        r.email,
        coalesce(p_email_subject, 'SCOS: ' || p_title),
        'notification',
        jsonb_build_object('title', p_title, 'body', p_body, 'href', p_href, 'category', p_category),
        'queued',
        case when r.email_pref = 'daily' and not v_mandatory then v_daily else now() end
      )
      returning id into v_email_id;
      if r.email_pref <> 'daily' or v_mandatory then
        v_emails := v_emails || v_email_id;
      end if;
    end if;
  end loop;

  insert into public.audit_log (actor_id, committee_id, action, entity_type, entity_id, source, meta)
  values (
    v_actor,
    p_committee,
    'notification.send',
    'notification',
    null,
    case when v_actor is null then 'system' else 'db' end,
    jsonb_build_object('type', p_type, 'category', p_category, 'audience', p_audience, 'recipients', coalesce(array_length(v_recipients, 1), 0), 'title', p_title)
  );

  return jsonb_build_object('delivered', v_delivered, 'emails', to_jsonb(v_emails));
end;
$$;

revoke all on function public.notify_event(text, text, text, text, text, text, uuid, uuid, text, text) from public, anon;
grant execute on function public.notify_event(text, text, text, text, text, text, uuid, uuid, text, text) to authenticated, service_role;

-- Live delivery.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end
$$;
