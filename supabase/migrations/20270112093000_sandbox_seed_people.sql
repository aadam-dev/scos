-- The visitor joins after the practice records are written, so the seed only
-- names people who already belong to that practice committee.
create or replace function public.seed_sandbox_records(p_owner uuid, p_committee uuid, p_chair uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_meeting uuid := gen_random_uuid(); v_next uuid := gen_random_uuid(); v_log uuid := gen_random_uuid(); v_fund uuid := gen_random_uuid(); v_cycle uuid;
begin
  insert into public.meetings (id, committee_id, title, scheduled_at, location, status, category, visibility, created_by, chair_id)
  values
    (v_meeting, p_committee, 'Monthly committee meeting', now() - interval '12 days', 'Practice room', 'completed', 'general', 'committee', p_chair, p_chair),
    (v_next, p_committee, 'Planning the next outreach', now() + interval '5 days', 'Practice room', 'scheduled', 'general', 'committee', p_chair, p_chair);
  insert into public.attendance (meeting_id, member_id, status, marked_via)
  values (v_meeting, p_chair, 'present', 'button'), (v_meeting, p_member, 'present', 'button');

  insert into public.activities (id, committee_id, title, date, category, description, duration_minutes, location, participation_type, created_by, lifecycle_status)
  values (v_log, p_committee, 'School visit', current_date - 6, 'Outreach', 'A practice visit, with the hours already written up.', 90, 'A nearby school', 'on_ground', p_member, 'logged');
  insert into public.activity_participants (activity_id, member_id, claimed_minutes, approved_minutes)
  values (v_log, p_member, 90, 90);

  insert into public.finance_entries (committee_id, campaign, entry_type, amount, currency, note, created_by)
  values
    (p_committee, 'Practice term', 'in', 400, 'USD', 'Opening balance for the practice ledger', p_chair),
    (p_committee, 'Practice term', 'out', 45, 'USD', 'Printing for the school visit', p_chair);

  insert into public.committee_contacts (committee_id, full_name, title, email)
  values (p_committee, 'Practice Chair', 'Chair', 'chair.' || replace(p_committee::text, '-', '') || '@sandbox.scos.invalid');

  insert into public.officer_requests (committee_id, author_id, author_name, kind, title, details, status)
  values (p_committee, p_chair, 'Practice Chair', 'idea', 'A shared noticeboard for visits', 'The practice committee wants one place to record who they visited and who to follow up.', 'open');

  insert into public.funding_requests (id, committee_id, author_id, author_name, title, goal, audience, place, programme_on, half_year, status, asked, sent_by, sent_at)
  values (v_fund, p_committee, p_chair, 'Practice Chair', 'Transport for the school visit', 'Cover the bus fare for members going to the practice school visit.', 'Students at the school', 'Practice campus', current_date + 10, public.half_year(current_date), 'sent', 80, p_chair, now());
  insert into public.funding_lines (request_id, item, quantity, unit_cost, usd, sort)
  values (v_fund, 'Bus fare', 8, 10, 80, 1);

  select id into v_cycle from public.awareness_cycles order by created_at desc limit 1;
  if v_cycle is not null then
    insert into public.awareness_reports (cycle_id, committee_id, status, submitted_at)
    values (v_cycle, p_committee, 'submitted', now() - interval '2 days')
    on conflict (cycle_id, committee_id) do nothing;
  end if;
end $$;
