-- Going live: every door that did not need to be open is closed.

-- 1. Supabase hands anon and authenticated every privilege on every new table, and trusts row rules to hold them back.
--    A view that runs as its owner has no row rules: `public_committees` let anyone on the internet edit committees.
do $$
declare r record;
begin
  for r in select c.oid::regclass as rel, c.relkind from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') loop
    execute format('revoke all on %s from anon', r.rel);
    execute format('revoke truncate, references, trigger on %s from authenticated', r.rel);
    if r.relkind in ('v', 'm') then
      execute format('revoke insert, update, delete on %s from authenticated', r.rel);
    end if;
  end loop;
end $$;

-- What a visitor may read. Row rules still choose the rows; `committees` gives a visitor none and is only used to keep the project awake.
grant select on public.public_committees, public.events, public.outreach_opportunities, public.sc_webinars, public.committees to anon;

-- New tables and functions start closed. Each migration grants what it needs.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;

-- 2. Functions a visitor has no use for. Checking a certificate is the one that is public on purpose.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname, p.prorettype = 'trigger'::regtype as is_trigger
           from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    if f.proname <> 'check_certificate' then
      -- Keep signed-in access where it came from the blanket grant to everyone.
      if not f.is_trigger and has_function_privilege('authenticated', f.sig, 'execute') then
        execute format('grant execute on function %s to authenticated', f.sig);
      end if;
      execute format('grant execute on function %s to service_role', f.sig);
      execute format('revoke execute on function %s from public, anon', f.sig);
    end if;
    if f.is_trigger then
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
end $$;

-- Only the server counts attempts. A signed-in person could use up somebody else's.
revoke execute on function public.hit_rate_limit(text, integer, integer) from authenticated;

-- 3. An edited comment has to stay where the editor is allowed to be.
do $$
declare q text;
begin
  select qual into q from pg_policies where schemaname = 'public' and tablename = 'awareness_comments' and policyname = 'awareness comments update';
  if q is not null then
    execute format('alter policy "awareness comments update" on public.awareness_comments with check (%s)', q);
  end if;
end $$;

-- 4. Accounts are made by signing up, never by a chair writing a profile.
drop policy if exists "admin insert profile in committee" on public.profiles;

-- 5. The storage itself refuses what the app would refuse, so going round the app gains nothing.
update storage.buckets set file_size_limit = 4 * 1024 * 1024,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'] where id = 'activity-media';
update storage.buckets set file_size_limit = 25 * 1024 * 1024,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png','image/webp','application/zip','text/csv','application/msword','application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] where id = 'committee-assets';

-- 6. Links people are shown. A "javascript:" address would run in the reader's browser, and a notification only ever opens a page of SCOS.
--    NOT VALID: rows already there are left alone, new and changed ones are held to it.
do $$
declare t record;
begin
  for t in select * from (values ('events', 'join_url'), ('events', 'registration_url'), ('sc_webinars', 'join_url'), ('sc_webinars', 'registration_url'),
                                 ('committees', 'logo_url'), ('profiles', 'avatar_url')) v(tab, col) loop
    if exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = t.tab and c.column_name = t.col)
       and not exists (select 1 from pg_constraint where conname = t.tab || '_' || t.col || '_safe') then
      execute format('alter table public.%I add constraint %I check (%I is null or %I !~* %L) not valid', t.tab, t.tab || '_' || t.col || '_safe', t.col, t.col, '^\s*(javascript|data|vbscript)\s*:');
    end if;
  end loop;
  if not exists (select 1 from pg_constraint where conname = 'notifications_href_inside') then
    alter table public.notifications add constraint notifications_href_inside check (href is null or href ~ '^/($|[^/\\])') not valid;
  end if;
end $$;
