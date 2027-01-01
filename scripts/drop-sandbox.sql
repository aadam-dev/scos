-- Remove every practice committee and the made-up people in them.
-- Live committees, rosters, contacts and officer invites are left alone.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/drop-sandbox.sql

begin;

update public.profiles p
set committee_id = null,
    membership_status = case when p.platform_role = 'officer' then p.membership_status else 'pending_review' end,
    role = 'member',
    "position" = 'none',
    sandbox_view = null
where p.sandbox_view is not null
   or p.committee_id in (select id from public.committees where is_sandbox)
   or p.email like '%@sandbox.scos.invalid';

update public.committees set sandbox_owner = null where is_sandbox;
delete from public.committees where is_sandbox;
delete from public.awareness_cycles where sandbox_owner is not null;
delete from auth.users where email like '%@sandbox.scos.invalid';

commit;
