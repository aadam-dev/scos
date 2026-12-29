-- Money round: nobody approves, sends or overwrites a budget they haven't seen, money that
-- arrives short is counted as what arrived, and a wrong ledger entry can be taken out.
-- p_seen is the budget's updated_at when the page was opened.

drop function if exists public.decide_funding(uuid, text, jsonb, text);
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
    if f.status <> 'sent' then raise exception 'It is not waiting for a decision.' using errcode = 'P0001'; end if;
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
revoke all on function public.decide_funding(uuid, text, jsonb, text, timestamptz) from public, anon;
grant execute on function public.decide_funding(uuid, text, jsonb, text, timestamptz) to authenticated, service_role;

drop function if exists public.send_funding_request(uuid, text);
CREATE OR REPLACE FUNCTION public.send_funding_request(p_id uuid, p_message text DEFAULT NULL::text, p_seen timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f public.funding_requests;
begin
  if not public.is_active_member() or not public.is_committee_admin() then raise exception 'Your chair or secretary sends it.' using errcode = 'P0001'; end if;
  select * into f from public.funding_requests where id = p_id and committee_id = public.current_user_committee_id() for update;
  if not found then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
  if f.status not in ('draft', 'question') then raise exception 'It has already been sent.' using errcode = 'P0001'; end if;
  if p_seen is not null and f.updated_at is distinct from p_seen then raise exception 'This budget has changed since you opened it. Reload the page and look at it again.' using errcode = 'P0001'; end if;
  if f.programme_on < current_date then raise exception 'The programme date has passed. IOU approves money before it is spent.' using errcode = 'P0001'; end if;
  if f.asked <= 0 or not exists (select 1 from public.funding_lines where request_id = f.id) then raise exception 'Add the budget first.' using errcode = 'P0001'; end if;
  if f.status = 'question' and nullif(trim(p_message), '') is null then raise exception 'Answer the officer''s question.' using errcode = 'P0001'; end if;
  perform public.say_about_funding(f.id, p_message, false);
  update public.funding_requests set status = 'sent', sent_by = auth.uid(), sent_at = now(), updated_at = now() where id = f.id;
  perform public.note_in_audit('funding.sent', 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', f.asked));
end $function$;
revoke all on function public.send_funding_request(uuid, text, timestamptz) from public, anon;
grant execute on function public.send_funding_request(uuid, text, timestamptz) to authenticated, service_role;

drop function if exists public.save_funding_request(uuid, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.save_funding_request(p_id uuid, p jsonb, p_lines jsonb, p_seen timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me public.profiles; f public.funding_requests; v uuid := p_id; l jsonb; n int := 0;
  v_currency text := upper(coalesce(nullif(trim(p ->> 'price_currency'), ''), 'USD'));
  v_rate numeric := case when upper(coalesce(nullif(trim(p ->> 'price_currency'), ''), 'USD')) = 'USD' then 1 else round((p ->> 'rate')::numeric, 6) end;
  v_total numeric := 0; v_usd numeric; v_share numeric := coalesce((p ->> 'own_share')::numeric, 0);
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or me.committee_id is null or not public.is_money_person() then raise exception 'The treasurer, chair or secretary writes a funding request.' using errcode = '42501'; end if;
  if v_rate is null or v_rate <= 0 or v_rate > 100000000 then raise exception 'Check the exchange rate.' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 40 then raise exception 'Add between 1 and 40 lines to the budget.' using errcode = 'P0001'; end if;
  if p_id is null then
    if (select count(*) from public.funding_requests where committee_id = me.committee_id and status = 'draft') >= 20 then raise exception 'You have 20 drafts. Send or delete one first.' using errcode = 'P0001'; end if;
    insert into public.funding_requests (committee_id, author_id, author_name, title, programme_on, half_year, place, audience, goal)
    values (me.committee_id, me.id, me.full_name, trim(p ->> 'title'), (p ->> 'programme_on')::date, public.half_year((p ->> 'programme_on')::date), trim(p ->> 'place'), trim(p ->> 'audience'), trim(p ->> 'goal'))
    returning id into v;
  else
    select * into f from public.funding_requests where id = p_id and committee_id = me.committee_id for update;
    if not found then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
    if f.status not in ('draft', 'question') then raise exception 'It has been sent, so it can''t be changed now.' using errcode = 'P0001'; end if;
    if p_seen is not null and f.updated_at is distinct from p_seen then raise exception 'Someone else changed this budget while you had it open. Copy what you need, then reload the page.' using errcode = 'P0001'; end if;
  end if;
  delete from public.funding_lines where request_id = v;
  for l in select * from jsonb_array_elements(p_lines) loop
    n := n + 1;
    v_usd := round((l ->> 'quantity')::numeric * (l ->> 'unit_cost')::numeric / v_rate, 2);
    if v_usd is null or v_usd < 0.01 then raise exception 'Line % comes to less than one cent. Check the price and the rate.', n using errcode = 'P0001'; end if;
    insert into public.funding_lines (request_id, sort, item, quantity, unit_cost, usd) values (v, n, trim(l ->> 'item'), (l ->> 'quantity')::numeric, (l ->> 'unit_cost')::numeric, v_usd);
    v_total := v_total + v_usd;
  end loop;
  if v_share < 0 or v_share >= v_total then raise exception 'What you pay yourselves has to be less than the whole budget.' using errcode = 'P0001'; end if;
  update public.funding_requests set
    title = trim(p ->> 'title'), programme_on = (p ->> 'programme_on')::date, half_year = public.half_year((p ->> 'programme_on')::date),
    place = trim(p ->> 'place'), audience = trim(p ->> 'audience'), goal = trim(p ->> 'goal'), needed_by = nullif(p ->> 'needed_by', '')::date,
    price_currency = v_currency, rate = v_rate, rate_on = current_date, own_share = v_share, asked = v_total - v_share, updated_at = now()
  where id = v;
  if v_currency <> 'USD' then perform public.save_rate(v_currency, v_rate); end if;
  return v;
end $function$;
revoke all on function public.save_funding_request(uuid, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.save_funding_request(uuid, jsonb, jsonb, timestamptz) to authenticated, service_role;

drop function if exists public.funding_received(uuid, date, numeric);
CREATE OR REPLACE FUNCTION public.funding_received(p_id uuid, p_on date, p_amount numeric, p_seen timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f public.funding_requests; v_had numeric;
begin
  if not public.is_money_person() then raise exception 'The treasurer, chair or secretary confirms it.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id and committee_id = public.current_user_committee_id() for update;
  if not found then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
  v_had := coalesce(f.received_amount, 0);
  -- The rest may come later, so a part payment can be added to. Only from a page that shows the first part.
  if not (f.status = 'approved' or (f.status = 'received' and p_seen is not null and v_had < f.approved)) then raise exception 'This is not waiting for money.' using errcode = 'P0001'; end if;
  if p_seen is not null and f.updated_at is distinct from p_seen then raise exception 'This has changed since you opened it. Reload the page and look at it again.' using errcode = 'P0001'; end if;
  if p_on is null or p_on > current_date or p_on < f.decided_at::date then raise exception 'Pick the day it arrived.' using errcode = 'P0001'; end if;
  if p_amount is null or p_amount <= 0 or v_had + round(p_amount, 2) > f.approved then raise exception 'It can''t be more than the USD % still to come.', to_char(f.approved - v_had, 'FM999,999,990.00') using errcode = 'P0001'; end if;
  insert into public.finance_entries (committee_id, campaign, entry_type, amount, currency, note, created_by, funding_id, created_at)
  values (f.committee_id, f.title, 'in', round(p_amount, 2), 'USD', 'Funding from IOU', auth.uid(), f.id, case when p_on = current_date then now() else p_on + time '12:00' end);
  update public.funding_requests set status = 'received', received_on = coalesce(f.received_on, p_on), received_amount = v_had + round(p_amount, 2), updated_at = now() where id = f.id;
  perform public.note_in_audit('funding.received', 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', round(p_amount, 2)));
end $function$;
revoke all on function public.funding_received(uuid, date, numeric, timestamptz) from public, anon;
grant execute on function public.funding_received(uuid, date, numeric, timestamptz) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.review_funding_report(p_id uuid, p_accept boolean, p_returned numeric DEFAULT 0, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f public.funding_requests; v_spent numeric; v_most numeric;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers review a report.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id for update;
  if not found or f.status <> 'reported' then raise exception 'There is no report waiting.' using errcode = 'P0001'; end if;
  if auth.uid() in (f.author_id, f.sent_by, f.reported_by) then raise exception 'Another SC Officer has to review your own report.' using errcode = 'P0001'; end if;
  if p_accept then
    select coalesce(sum(amount), 0) into v_spent from public.finance_entries where funding_id = f.id and entry_type = 'out';
    v_most := greatest(coalesce(f.received_amount, f.approved) - v_spent, 0);
    if coalesce(p_returned, 0) < 0 or coalesce(p_returned, 0) > v_most then raise exception 'At most USD % was left over.', to_char(v_most, 'FM999,999,990.00') using errcode = 'P0001'; end if;
    update public.funding_requests set status = 'closed', returned = round(coalesce(p_returned, 0), 2), closed_at = now(), updated_at = now() where id = f.id;
    if round(coalesce(p_returned, 0), 2) > 0 then
      insert into public.finance_entries (committee_id, campaign, entry_type, amount, currency, note, created_by, funding_id)
      values (f.committee_id, f.title, 'out', round(p_returned, 2), 'USD', 'Sent back to IOU', auth.uid(), f.id);
    end if;
  else
    if nullif(trim(p_note), '') is null then raise exception 'Say what is missing.' using errcode = 'P0001'; end if;
    update public.funding_requests set status = 'received', updated_at = now() where id = f.id;
  end if;
  perform public.say_about_funding(f.id, p_note, true);
  perform public.note_in_audit(case when p_accept then 'funding.closed' else 'funding.report_returned' end, 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', case when p_accept and coalesce(p_returned, 0) > 0 then round(p_returned, 2) end));
end $function$;

-- Once a request is finished, money that never arrived is free to give again.
CREATE OR REPLACE FUNCTION public.funding_given(p_half text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(sum(case when status = 'closed' then coalesce(received_amount, approved) else approved end - returned), 0) from public.funding_requests
  where half_year = p_half and status in ('approved', 'received', 'reported', 'closed')
$function$;

CREATE OR REPLACE FUNCTION public.guard_funding_entry()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare f public.funding_requests;
begin
  -- The functions here, and clean-up when an account is deleted, run as the owner.
  if current_user <> 'authenticated' then return coalesce(new, old); end if;
  -- An entry carries the name of whoever adds it, and a day that can be true.
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  elsif tg_op = 'UPDATE' then
    new.created_by := old.created_by;
  end if;
  if tg_op <> 'DELETE' and (tg_op = 'INSERT' or new.created_at is distinct from old.created_at) and (new.created_at > now() + interval '1 day' or new.created_at < now() - interval '5 years') then
    raise exception 'Check the date. It can''t be in the future or more than five years ago.' using errcode = 'P0001';
  end if;
  if tg_op <> 'DELETE' and (tg_op = 'INSERT' or new.amount is distinct from old.amount) and (new.amount < 0.01 or new.amount > 1000000) then
    raise exception 'That comes to more than a million dollars, or to nothing. Check the amount and the rate.' using errcode = 'P0001';
  end if;
  if tg_op <> 'INSERT' and old.funding_id is not null then
    if old.entry_type = 'in' then raise exception 'This is IOU''s money coming in. It stays with its request.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.funding_requests where id = old.funding_id and status in ('reported', 'closed')) then
      raise exception 'The report has been sent, so its spending can''t be changed.' using errcode = 'P0001';
    end if;
  end if;
  if tg_op <> 'DELETE' and num_nonnulls(new.funding_id, new.funding_line_id) > 0
     and (tg_op = 'INSERT' or (new.funding_id, new.funding_line_id, new.entry_type, new.committee_id) is distinct from (old.funding_id, old.funding_line_id, old.entry_type, old.committee_id)) then
    select r.* into f from public.funding_requests r join public.funding_lines l on l.request_id = r.id where l.id = new.funding_line_id and r.id = new.funding_id and r.committee_id = new.committee_id;
    if not found or new.entry_type <> 'out' then raise exception 'Pick a line from one of your approved budgets.' using errcode = 'P0001'; end if;
    if f.status not in ('approved', 'received') then raise exception 'That budget is not open for spending.' using errcode = 'P0001'; end if;
  end if;
  return coalesce(new, old);
end $function$;

-- A mistake in the ledger is taken out with a reason. The history keeps what it said.
create or replace function public.remove_finance_entry(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare e public.finance_entries; v_reason text := nullif(trim(p_reason), '');
begin
  if not public.is_money_person() then raise exception 'The treasurer, chair or secretary keeps the ledger.' using errcode = '42501'; end if;
  select * into e from public.finance_entries where id = p_id and committee_id = public.current_user_committee_id() for update;
  if not found then raise exception 'That entry is not in your ledger any more.' using errcode = 'P0001'; end if;
  if v_reason is null then raise exception 'Say what was wrong with it.' using errcode = 'P0001'; end if;
  if e.funding_id is not null and e.funding_line_id is null then raise exception 'This is IOU''s money. It stays with its request.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.funding_requests where id = e.funding_id and status in ('reported', 'closed')) then
    raise exception 'The report has been sent, so its spending can''t be changed.' using errcode = 'P0001';
  end if;
  update public.documents set deleted_at = now() where entity_type = 'finance_entry' and entity_id = e.id and deleted_at is null;
  delete from public.finance_entries where id = e.id;
  perform public.note_in_audit('finance.removed', 'finance_entries', e.id, e.committee_id, e.created_by,
    jsonb_build_object('title', coalesce(e.note, e.campaign), 'amount', e.amount, 'reason', left(v_reason, 500)));
end $$;
revoke all on function public.remove_finance_entry(uuid, text) from public, anon;
grant execute on function public.remove_finance_entry(uuid, text) to authenticated, service_role;

-- The treasurer keeps the Awareness Month figures too, without being able to change the rest of the report.
create or replace function public.save_awareness_funds(p_report uuid, p_collected numeric, p_spent numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare r public.awareness_reports;
begin
  if not public.is_money_person() then raise exception 'The chair, secretary or treasurer records the funds.' using errcode = '42501'; end if;
  select * into r from public.awareness_reports where id = p_report and committee_id = public.current_user_committee_id() for update;
  if not found then raise exception 'That report was not found.' using errcode = 'P0001'; end if;
  if r.status not in ('draft', 'returned') then raise exception 'The report has been sent, so the funds can''t be changed.' using errcode = 'P0001'; end if;
  if p_collected is null or p_spent is null or p_collected < 0 or p_spent < 0 or greatest(p_collected, p_spent) > 1000000 then raise exception 'Check the amounts.' using errcode = 'P0001'; end if;
  update public.awareness_reports set funds = jsonb_build_object('collected', round(p_collected, 2), 'spent', round(p_spent, 2), 'currency', 'USD') where id = r.id;
end $$;
revoke all on function public.save_awareness_funds(uuid, numeric, numeric) from public, anon;
grant execute on function public.save_awareness_funds(uuid, numeric, numeric) to authenticated, service_role;
