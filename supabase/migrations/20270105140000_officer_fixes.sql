-- Officer round: an officer can still decide after asking a question, All Rep meetings can be
-- changed and can't be planned in the past, and a deadline can only move later.

CREATE OR REPLACE FUNCTION public.decide_funding(p_id uuid, p_to text, p_lines jsonb DEFAULT NULL::jsonb, p_note text DEFAULT NULL::text, p_seen timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f public.funding_requests; l record; v_line numeric; v_sum numeric := 0; v_total numeric; v_pot numeric; v_left numeric; v_note text := nullif(trim(p_note), '');
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers decide on funding.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id for update;
  if not found or f.status = 'draft' then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
  if auth.uid() in (f.author_id, f.sent_by) then raise exception 'Another SC Officer has to decide on your own request.' using errcode = 'P0001'; end if;
  if p_seen is not null and f.updated_at is distinct from p_seen then raise exception 'This budget has changed since you opened it. Reload the page and look at it again.' using errcode = 'P0001'; end if;
  if p_to = 'reopen' then
    if f.status not in ('approved', 'declined') then raise exception 'Only a decision with no money sent can be changed.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.finance_entries where funding_id = f.id) then raise exception 'The committee has already spent from it.' using errcode = 'P0001'; end if;
    if v_note is null then raise exception 'Say why the decision is changing.' using errcode = 'P0001'; end if;
    update public.funding_lines set approved = null where request_id = f.id;
    update public.funding_requests set status = 'sent', approved = null, decided_by = null, decided_at = null, updated_at = now() where id = f.id;
  else
    -- A question doesn't tie the officer's hands: they can add to it, or decide without the answer.
    if f.status not in ('sent', 'question') then raise exception 'It is not waiting for a decision.' using errcode = 'P0001'; end if;
    if p_to in ('question', 'declined') then
      if v_note is null then raise exception '%', case p_to when 'question' then 'Write your question.' else 'Say why, so they can plan again.' end using errcode = 'P0001'; end if;
      update public.funding_requests set status = p_to, decided_by = case when p_to = 'declined' then auth.uid() end, decided_at = case when p_to = 'declined' then now() end, updated_at = now() where id = f.id;
    elsif p_to = 'approved' then
      for l in select * from public.funding_lines where request_id = f.id loop
        -- Every line has to be answered. A line that isn't there belongs to a newer budget.
        v_line := (p_lines ->> l.id::text)::numeric;
        if v_line is null then raise exception 'This budget has changed since you opened it. Reload the page and look at it again.' using errcode = 'P0001'; end if;
        if v_line < 0 or v_line > l.usd then raise exception 'You can lower a line, not raise it.' using errcode = 'P0001'; end if;
        update public.funding_lines set approved = v_line where id = l.id;
        v_sum := v_sum + v_line;
      end loop;
      v_total := v_sum - f.own_share;
      if v_total <= 0 then raise exception 'Nothing is left to approve. Decline it instead.' using errcode = 'P0001'; end if;
      if v_total < f.asked and v_note is null then raise exception 'Say why it was reduced.' using errcode = 'P0001'; end if;
      perform pg_advisory_xact_lock(hashtext('funding_pot:' || f.half_year));
      select amount into v_pot from public.funding_pots where half_year = f.half_year;
      if not found then raise exception 'Set the funds for % first.', public.half_label(f.half_year) using errcode = 'P0001'; end if;
      v_left := v_pot - public.funding_given(f.half_year);
      if v_total > v_left then raise exception 'Only USD % is left for %.', to_char(v_left, 'FM999,999,990.00'), public.half_label(f.half_year) using errcode = 'P0001'; end if;
      update public.funding_requests set status = 'approved', approved = v_total, decided_by = auth.uid(), decided_at = now(), updated_at = now() where id = f.id;
    else raise exception 'Unknown step.' using errcode = 'P0001'; end if;
  end if;
  perform public.say_about_funding(f.id, v_note, true);
  perform public.note_in_audit('funding.' || p_to, 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', v_total, 'asked', f.asked));
  return v_total;
end $function$;

CREATE OR REPLACE FUNCTION public.plan_rep_meeting(p_title text, p_starts timestamp with time zone, p_link text, p_agenda text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v uuid;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can plan an All Rep meeting.' using errcode = '42501'; end if;
  if p_starts is null or p_starts < now() - interval '1 hour' or p_starts > now() + interval '2 years' then raise exception 'Pick a day and time that are still to come.' using errcode = 'P0001'; end if;
  insert into public.rep_meetings (title, starts_at, link, agenda, created_by) values (trim(p_title), p_starts, nullif(trim(p_link), ''), nullif(trim(p_agenda), ''), auth.uid()) returning id into v;
  perform public.note_in_audit('rep_meeting.planned', 'rep_meeting', v, null, null, jsonb_build_object('title', trim(p_title)));
  return v;
end $function$;

create or replace function public.change_rep_meeting(p_meeting uuid, p_title text, p_starts timestamptz, p_link text, p_agenda text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
-- True when the day or time moved, so everyone can be told.
declare m public.rep_meetings;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can change an All Rep meeting.' using errcode = '42501'; end if;
  select * into m from public.rep_meetings where id = p_meeting for update;
  if not found then raise exception 'Meeting not found.' using errcode = 'P0001'; end if;
  if m.opened_at is not null then raise exception 'Check-in has been opened, so this meeting stays as it is.' using errcode = 'P0001'; end if;
  if p_starts is null or (p_starts is distinct from m.starts_at and (p_starts < now() - interval '1 hour' or p_starts > now() + interval '2 years')) then raise exception 'Pick a day and time that are still to come.' using errcode = 'P0001'; end if;
  update public.rep_meetings set title = trim(p_title), starts_at = p_starts, link = nullif(trim(p_link), ''), agenda = nullif(trim(p_agenda), '') where id = m.id;
  perform public.note_in_audit('rep_meeting.changed', 'rep_meeting', m.id, null, null, jsonb_build_object('title', trim(p_title), 'starts_at', p_starts));
  return p_starts is distinct from m.starts_at;
end $$;
revoke all on function public.change_rep_meeting(uuid, text, timestamptz, text, text) from public, anon;
grant execute on function public.change_rep_meeting(uuid, text, timestamptz, text, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.save_judging_setup(p_judging uuid, p_winners integer, p_closes_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare g public.awareness_judging := public.judging_for_officer(p_judging);
begin
  if g.status = 'published' then raise exception 'The results are published. Take them back first.' using errcode = 'P0001'; end if;
  if (g.status = 'open' and p_closes_at is null) or (g.status in ('setup', 'open') and p_closes_at <= now()) then raise exception 'Pick a closing time that is still to come.' using errcode = 'P0001'; end if;
  if (g.winners, g.closes_at) is not distinct from (p_winners, p_closes_at) then return; end if;
  update public.awareness_judging set winners = p_winners, closes_at = p_closes_at where id = g.id;
  perform public.judging_log(g.id, 'judging.setup', auth.uid(), jsonb_build_object('winners', p_winners, 'closes_at', p_closes_at));
end $function$;

-- Extending gives more time. It can't take time away, or end in the past.
create or replace function public.guard_awareness_extension()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_due timestamptz;
begin
  if auth.uid() is null or new.deadline_override is null then return new; end if;
  if tg_op = 'UPDATE' and new.deadline_override is not distinct from old.deadline_override then return new; end if;
  select deadline into v_due from public.awareness_cycles where id = new.cycle_id;
  if tg_op = 'UPDATE' then v_due := greatest(v_due, old.deadline_override); end if;
  if new.deadline_override <= now() or new.deadline_override <= v_due then
    raise exception 'Pick a day after the current deadline, and still to come.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.guard_awareness_extension() from public, anon, authenticated;
drop trigger if exists trg_awareness_reports_extension on public.awareness_reports;
create trigger trg_awareness_reports_extension before insert or update on public.awareness_reports for each row execute function public.guard_awareness_extension();
