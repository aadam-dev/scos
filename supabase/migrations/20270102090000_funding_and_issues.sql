-- Funding requests with a budget, the funds officers have to give, exchange rates,
-- and students' issues that one officer follows through to an answer.
-- Every table here is read only from outside: changes go through the functions below.

create or replace function public.is_money_person()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_member() and (public.is_committee_admin() or public.is_committee_treasurer())
$$;

-- ── Exchange rates ───────────────────────────────────────────────────────────
-- Typed in by the committee: how much of its own currency one US dollar buys.
create table public.committee_rates (
  committee_id uuid not null references public.committees (id) on delete cascade,
  currency text not null check (currency ~ '^[A-Z]{3}$' and currency <> 'USD'),
  per_usd numeric(18, 6) not null check (per_usd > 0),
  checked_on date not null default current_date,
  set_by uuid references public.profiles (id) on delete set null,
  primary key (committee_id, currency)
);
create index committee_rates_set_by_idx on public.committee_rates (set_by);
alter table public.committee_rates enable row level security;
revoke all on public.committee_rates from public, anon, authenticated;
grant select on public.committee_rates to authenticated;
create policy "rates read" on public.committee_rates for select to authenticated using (
  (select public.is_sc_officer()) or (committee_id = (select public.current_user_committee_id()) and (select public.is_money_person()))
);

create or replace function public.save_rate(p_currency text, p_per_usd numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_committee uuid := public.current_user_committee_id(); v_currency text := upper(trim(p_currency));
begin
  if v_committee is null or not public.is_money_person() then raise exception 'Only the treasurer, chair or secretary sets the rate.' using errcode = '42501'; end if;
  if v_currency !~ '^[A-Z]{3}$' or v_currency = 'USD' then raise exception 'Use a three-letter currency code, such as GHS.' using errcode = 'P0001'; end if;
  if p_per_usd is null or p_per_usd <= 0 or p_per_usd > 100000000 then raise exception 'Check the exchange rate.' using errcode = 'P0001'; end if;
  insert into public.committee_rates values (v_committee, v_currency, p_per_usd, current_date, auth.uid())
  on conflict (committee_id, currency) do update set per_usd = excluded.per_usd, checked_on = excluded.checked_on, set_by = excluded.set_by;
end $$;

-- ── Funding requests ─────────────────────────────────────────────────────────
create table public.funding_pots (
  half_year text primary key check (half_year ~ '^\d{4}-S[12]$'),
  amount numeric(12, 2) not null check (amount >= 0),
  note text check (length(note) <= 500),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index funding_pots_updated_by_idx on public.funding_pots (updated_by);

create table public.funding_requests (
  id uuid primary key default gen_random_uuid(),
  committee_id uuid not null references public.committees (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  title text not null check (length(title) between 3 and 160),
  programme_on date not null,
  half_year text not null,
  place text not null check (length(place) between 2 and 160),
  audience text not null check (length(audience) between 2 and 300),
  goal text not null check (length(goal) between 10 and 3000),
  needed_by date,
  price_currency text not null default 'USD' check (price_currency ~ '^[A-Z]{3}$'),
  rate numeric(18, 6) not null default 1 check (rate > 0),
  rate_on date not null default current_date,
  own_share numeric(12, 2) not null default 0 check (own_share >= 0),
  asked numeric(12, 2) not null default 0 check (asked >= 0),
  approved numeric(12, 2) check (approved > 0),
  returned numeric(12, 2) not null default 0 check (returned >= 0),
  status text not null default 'draft' check (status in ('draft', 'sent', 'question', 'approved', 'declined', 'withdrawn', 'received', 'reported', 'closed')),
  sent_by uuid references public.profiles (id) on delete set null,
  sent_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  received_on date,
  received_amount numeric(12, 2),
  report text check (length(report) <= 4000),
  report_people integer check (report_people between 0 and 1000000),
  reported_by uuid references public.profiles (id) on delete set null,
  reported_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (price_currency <> 'USD' or rate = 1),
  check (status not in ('approved', 'received', 'reported', 'closed') or approved is not null),
  check (returned <= coalesce(approved, 0))
);
create index funding_requests_committee_idx on public.funding_requests (committee_id, created_at desc);
create index funding_requests_waiting_idx on public.funding_requests (sent_at) where status in ('sent', 'reported');
create index funding_requests_half_idx on public.funding_requests (half_year);
create index funding_requests_author_idx on public.funding_requests (author_id);
create index funding_requests_sent_by_idx on public.funding_requests (sent_by);
create index funding_requests_decided_by_idx on public.funding_requests (decided_by);
create index funding_requests_reported_by_idx on public.funding_requests (reported_by);

create table public.funding_lines (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.funding_requests (id) on delete cascade,
  sort integer not null,
  item text not null check (length(item) between 2 and 160),
  quantity numeric(10, 2) not null check (quantity > 0),
  unit_cost numeric(14, 2) not null check (unit_cost > 0),
  usd numeric(12, 2) not null check (usd > 0),
  approved numeric(12, 2) check (approved >= 0 and approved <= usd)
);
create index funding_lines_request_idx on public.funding_lines (request_id, sort);

-- What was said about a request: an officer's question, a reason, a committee's answer.
create table public.officer_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.officer_requests (id) on delete cascade,
  funding_id uuid references public.funding_requests (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  from_officer boolean not null,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  check (num_nonnulls(request_id, funding_id) = 1)
);
create index officer_messages_request_idx on public.officer_messages (request_id, created_at) where request_id is not null;
create index officer_messages_funding_idx on public.officer_messages (funding_id, created_at) where funding_id is not null;
create index officer_messages_author_idx on public.officer_messages (author_id);

alter table public.funding_pots enable row level security;
alter table public.funding_requests enable row level security;
alter table public.funding_lines enable row level security;
alter table public.officer_messages enable row level security;
revoke all on public.funding_pots, public.funding_requests, public.funding_lines, public.officer_messages from public, anon, authenticated;
grant select on public.funding_pots, public.funding_requests, public.funding_lines, public.officer_messages to authenticated;
create policy "pots read" on public.funding_pots for select to authenticated using ((select public.is_sc_officer()));
-- A draft is the committee's own until it is sent.
create policy "funding read" on public.funding_requests for select to authenticated using (
  (status <> 'draft' and (select public.is_sc_officer()))
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_money_person()))
);
create policy "funding lines read" on public.funding_lines for select to authenticated using (exists (select 1 from public.funding_requests f where f.id = request_id));
create policy "messages read" on public.officer_messages for select to authenticated using (
  exists (select 1 from public.funding_requests f where f.id = funding_id) or exists (select 1 from public.officer_requests r where r.id = request_id)
);

create or replace function public.half_label(p_half text)
returns text language sql immutable set search_path = public as $$
  select case when right(p_half, 2) = 'S1' then 'January to June ' else 'July to December ' end || left(p_half, 4)
$$;

/** What approvals have used up. Money sent back after a programme can be given again. */
create or replace function public.funding_given(p_half text)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(approved - returned), 0) from public.funding_requests
  where half_year = p_half and status in ('approved', 'received', 'reported', 'closed')
$$;

create or replace function public.set_funding_pot(p_half text, p_amount numeric, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_given numeric;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers set the funds.' using errcode = '42501'; end if;
  if p_half !~ '^\d{4}-S[12]$' or p_amount is null or p_amount < 0 then raise exception 'Check the amount.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('funding_pot:' || p_half));
  v_given := public.funding_given(p_half);
  if p_amount < v_given then raise exception 'USD % has already been approved for %, so it can''t be less than that.', to_char(v_given, 'FM999,999,990.00'), public.half_label(p_half) using errcode = 'P0001'; end if;
  insert into public.funding_pots values (p_half, p_amount, nullif(trim(p_note), ''), auth.uid(), now())
  on conflict (half_year) do update set amount = excluded.amount, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  perform public.note_in_audit('funding.pot', 'funding_pot', null, null, null, jsonb_build_object('title', public.half_label(p_half), 'amount', p_amount));
end $$;

/** Start a request or change a draft. The treasurer can prepare it; sending it is a separate step. */
create or replace function public.save_funding_request(p_id uuid, p jsonb, p_lines jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me public.profiles; f public.funding_requests; v uuid := p_id; l jsonb; n int := 0;
  v_currency text := upper(coalesce(nullif(trim(p ->> 'price_currency'), ''), 'USD'));
  v_rate numeric := case when upper(coalesce(nullif(trim(p ->> 'price_currency'), ''), 'USD')) = 'USD' then 1 else (p ->> 'rate')::numeric end;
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
end $$;

create or replace function public.say_about_funding(p_id uuid, p_body text, p_officer boolean)
returns void language sql security definer set search_path = public as $$
  insert into public.officer_messages (funding_id, author_id, author_name, from_officer, body)
  select p_id, p.id, p.full_name, p_officer, trim(p_body) from public.profiles p where p.id = auth.uid() and nullif(trim(p_body), '') is not null
$$;

create or replace function public.send_funding_request(p_id uuid, p_message text default null)
returns void language plpgsql security definer set search_path = public as $$
declare f public.funding_requests;
begin
  if not public.is_active_member() or not public.is_committee_admin() then raise exception 'Your chair or secretary sends it.' using errcode = 'P0001'; end if;
  select * into f from public.funding_requests where id = p_id and committee_id = public.current_user_committee_id() for update;
  if not found then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
  if f.status not in ('draft', 'question') then raise exception 'It has already been sent.' using errcode = 'P0001'; end if;
  if f.programme_on < current_date then raise exception 'The programme date has passed. IOU approves money before it is spent.' using errcode = 'P0001'; end if;
  if f.asked <= 0 or not exists (select 1 from public.funding_lines where request_id = f.id) then raise exception 'Add the budget first.' using errcode = 'P0001'; end if;
  if f.status = 'question' and nullif(trim(p_message), '') is null then raise exception 'Answer the officer''s question.' using errcode = 'P0001'; end if;
  perform public.say_about_funding(f.id, p_message, false);
  update public.funding_requests set status = 'sent', sent_by = auth.uid(), sent_at = now(), updated_at = now() where id = f.id;
  perform public.note_in_audit('funding.sent', 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', f.asked));
end $$;

create or replace function public.withdraw_funding_request(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare f public.funding_requests;
begin
  if not public.is_money_person() then raise exception 'You can''t do that here.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id and committee_id = public.current_user_committee_id() for update;
  if not found then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
  if f.status = 'draft' then
    update public.documents set deleted_at = now() where entity_type = 'funding_request' and entity_id = f.id and deleted_at is null;
    delete from public.funding_requests where id = f.id;
  elsif f.status in ('sent', 'question') and public.is_committee_admin() then
    update public.funding_requests set status = 'withdrawn', updated_at = now() where id = f.id;
    perform public.note_in_audit('funding.withdrawn', 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title));
  else raise exception 'It can''t be taken back now.' using errcode = 'P0001'; end if;
end $$;

/** question, approved, declined, or reopen a decision before any money has moved. */
create or replace function public.decide_funding(p_id uuid, p_to text, p_lines jsonb default null, p_note text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare f public.funding_requests; l record; v_line numeric; v_sum numeric := 0; v_total numeric; v_pot numeric; v_left numeric; v_note text := nullif(trim(p_note), '');
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers decide on funding.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id for update;
  if not found or f.status = 'draft' then raise exception 'That request was not found.' using errcode = 'P0001'; end if;
  if auth.uid() in (f.author_id, f.sent_by) then raise exception 'Another SC Officer has to decide on your own request.' using errcode = 'P0001'; end if;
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
        v_line := coalesce((p_lines ->> l.id::text)::numeric, l.usd);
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
end $$;

-- ── The ledger ───────────────────────────────────────────────────────────────
alter table public.finance_entries
  add column local_currency text check (local_currency ~ '^[A-Z]{3}$' and local_currency <> 'USD'),
  add column local_amount numeric(14, 2) check (local_amount > 0),
  add column rate numeric(18, 6) check (rate > 0),
  add column funding_id uuid references public.funding_requests (id) on delete set null,
  add column funding_line_id uuid references public.funding_lines (id) on delete set null,
  add constraint finance_entries_rate check (num_nonnulls(local_currency, local_amount, rate) in (0, 3) and (rate is null or abs(amount - local_amount / rate) <= 0.01));
create index finance_entries_funding_idx on public.finance_entries (funding_id) where funding_id is not null;
create index finance_entries_funding_line_idx on public.finance_entries (funding_line_id) where funding_line_id is not null;

/** Spending is matched to an approved line, and stays as it is once the committee has reported on it. */
create or replace function public.guard_funding_entry()
returns trigger language plpgsql set search_path = public as $$
declare f public.funding_requests;
begin
  -- The functions here, and clean-up when an account is deleted, run as the owner.
  if current_user <> 'authenticated' then return coalesce(new, old); end if;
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
end $$;
create trigger trg_funding_entry before insert or update or delete on public.finance_entries for each row execute function public.guard_funding_entry();

create or replace function public.funding_received(p_id uuid, p_on date, p_amount numeric)
returns void language plpgsql security definer set search_path = public as $$
declare f public.funding_requests;
begin
  if not public.is_money_person() then raise exception 'The treasurer, chair or secretary confirms it.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id and committee_id = public.current_user_committee_id() for update;
  if not found or f.status <> 'approved' then raise exception 'This is not waiting for money.' using errcode = 'P0001'; end if;
  if p_on is null or p_on > current_date or p_on < f.decided_at::date then raise exception 'Pick the day it arrived.' using errcode = 'P0001'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > f.approved then raise exception 'It can''t be more than the USD % that was approved.', to_char(f.approved, 'FM999,999,990.00') using errcode = 'P0001'; end if;
  insert into public.finance_entries (committee_id, campaign, entry_type, amount, currency, note, created_by, funding_id, created_at)
  values (f.committee_id, f.title, 'in', round(p_amount, 2), 'USD', 'Funding from IOU', auth.uid(), f.id, case when p_on = current_date then now() else p_on + time '12:00' end);
  update public.funding_requests set status = 'received', received_on = p_on, received_amount = round(p_amount, 2), updated_at = now() where id = f.id;
  perform public.note_in_audit('funding.received', 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title, 'amount', round(p_amount, 2)));
end $$;

create or replace function public.report_funding(p_id uuid, p_report text, p_people integer)
returns void language plpgsql security definer set search_path = public as $$
declare f public.funding_requests;
begin
  if not public.is_money_person() then raise exception 'The treasurer, chair or secretary writes the report.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id and committee_id = public.current_user_committee_id() for update;
  if not found or f.status <> 'received' then raise exception 'This is not waiting for a report.' using errcode = 'P0001'; end if;
  if f.programme_on > current_date then raise exception 'Report after the programme has taken place.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_report, ''))) < 10 then raise exception 'Say what happened.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.finance_entries where funding_id = f.id and entry_type = 'out') then raise exception 'Add what you spent to the ledger first.' using errcode = 'P0001'; end if;
  update public.funding_requests set status = 'reported', report = trim(p_report), report_people = p_people, reported_by = auth.uid(), reported_at = now(), updated_at = now() where id = f.id;
  perform public.note_in_audit('funding.reported', 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title));
end $$;

create or replace function public.review_funding_report(p_id uuid, p_accept boolean, p_returned numeric default 0, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare f public.funding_requests; v_spent numeric; v_most numeric;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers review a report.' using errcode = '42501'; end if;
  select * into f from public.funding_requests where id = p_id for update;
  if not found or f.status <> 'reported' then raise exception 'There is no report waiting.' using errcode = 'P0001'; end if;
  if auth.uid() in (f.author_id, f.sent_by, f.reported_by) then raise exception 'Another SC Officer has to review your own report.' using errcode = 'P0001'; end if;
  if p_accept then
    select coalesce(sum(amount), 0) into v_spent from public.finance_entries where funding_id = f.id and entry_type = 'out';
    v_most := greatest(f.approved - v_spent, 0);
    if coalesce(p_returned, 0) < 0 or coalesce(p_returned, 0) > v_most then raise exception 'At most USD % was left over.', to_char(v_most, 'FM999,999,990.00') using errcode = 'P0001'; end if;
    update public.funding_requests set status = 'closed', returned = round(coalesce(p_returned, 0), 2), closed_at = now(), updated_at = now() where id = f.id;
  else
    if nullif(trim(p_note), '') is null then raise exception 'Say what is missing.' using errcode = 'P0001'; end if;
    update public.funding_requests set status = 'received', updated_at = now() where id = f.id;
  end if;
  perform public.say_about_funding(f.id, p_note, true);
  perform public.note_in_audit(case when p_accept then 'funding.closed' else 'funding.report_returned' end, 'funding_request', f.id, f.committee_id, f.author_id, jsonb_build_object('title', f.title));
end $$;

-- ── Quotes, and pictures from the programme ──────────────────────────────────
alter table public.documents drop constraint documents_entity_type_check;
alter table public.documents add constraint documents_entity_type_check check (entity_type in ('awareness_entry', 'awareness_report', 'awareness_programme', 'meeting', 'event', 'activity', 'finance_entry', 'funding_request', 'committee', 'programme'));
create or replace function public.guard_funding_document()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.entity_type = 'funding_request' and not (public.is_money_person() and exists (
    select 1 from public.funding_requests f where f.id = new.entity_id and f.committee_id = new.committee_id and f.committee_id = public.current_user_committee_id()
      and f.status in ('draft', 'sent', 'question', 'approved', 'received'))) then
    raise exception 'Files can''t be added to this request.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_funding_document before insert or update on public.documents for each row execute function public.guard_funding_document();

CREATE OR REPLACE FUNCTION public.can_read_document(d documents)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
declare
  e record;
begin
  if d.deleted_at is not null then
    return false;
  end if;
  if d.owner_id = auth.uid() then
    return true;
  end if;
  if d.access = 'admins' then
    return public.can_admin_committee(d.committee_id);
  end if;

  -- Evidence on a log: the people in it, their chair and secretary, and the officers once it has gone to IOU.
  if d.entity_type = 'activity' then
    select x.committee_id, x.created_by, x.lifecycle_status::text as stage into e from public.activities x where x.id = d.entity_id;
    if not found then return false; end if;
    if public.is_sc_officer() and e.stage in ('submitted_to_iou', 'iou_reviewed') then return true; end if;
    return e.committee_id = public.current_user_committee_id() and public.is_active_member()
      and (public.is_committee_admin() or e.created_by = auth.uid()
        or exists (select 1 from public.activity_participants p where p.activity_id = d.entity_id and p.member_id = auth.uid()));
  end if;

  if d.entity_type = 'awareness_entry' then
    select ae.cycle_id, ae.committee_id into e from public.awareness_entries ae where ae.id = d.entity_id;
    if not found then return false; end if;
    return (e.committee_id = public.current_user_committee_id() and public.is_active_member())
      or (public.is_sc_officer() and public.awareness_visible_to_officers(e.cycle_id, e.committee_id));
  end if;

  if d.entity_type = 'awareness_report' then
    select ar.cycle_id, ar.committee_id into e from public.awareness_reports ar where ar.id = d.entity_id;
    if not found then return false; end if;
    return (e.committee_id = public.current_user_committee_id() and public.is_active_member())
      or (public.is_sc_officer() and public.awareness_visible_to_officers(e.cycle_id, e.committee_id));
  end if;

  if d.entity_type in ('awareness_programme', 'programme') then
    return public.is_sc_officer();
  end if;

  if d.entity_type = 'meeting' then
    if d.entity_id is null or not public.can_read_meeting(d.entity_id) then
      return false;
    end if;
    if public.can_manage_meeting(d.entity_id) or public.is_sc_officer() then
      return true;
    end if;
    if d.access = 'officers' then
      return false;
    end if;
    if d.access = 'participants' then
      return public.is_meeting_participant(d.entity_id);
    end if;
    return public.is_active_member();
  end if;

  -- A draft budget's quotes are the committee's own until it is sent.
  if d.entity_type = 'funding_request' then
    return (d.committee_id = public.current_user_committee_id() and public.is_money_person())
      or (public.is_sc_officer() and exists (select 1 from public.funding_requests f where f.id = d.entity_id and f.status <> 'draft'));
  end if;

  if d.entity_type = 'finance_entry' then
    return public.is_sc_officer()
      or (d.committee_id = public.current_user_committee_id()
          and public.is_active_member()
          and (public.is_committee_admin() or public.is_committee_treasurer()));
  end if;

  if d.access = 'officers' then
    return public.is_sc_officer();
  end if;
  return public.is_sc_officer()
    or (d.committee_id is not null and d.committee_id = public.current_user_committee_id() and public.is_active_member());
end;
$function$;

-- ── Students' issues ─────────────────────────────────────────────────────────
alter table public.officer_requests
  add column urgent boolean not null default false,
  add column owner_id uuid references public.profiles (id) on delete set null,
  add column first_reply_at timestamptz;
create index officer_requests_owner_idx on public.officer_requests (owner_id) where owner_id is not null;
alter table public.officer_requests drop constraint officer_requests_status_check;
alter table public.officer_requests add constraint officer_requests_status_check check (status in ('open', 'approved', 'declined', 'answered', 'withdrawn', 'looking', 'waiting', 'solved'));
-- Issues already answered become solved, with the answer as the first message.
insert into public.officer_messages (request_id, author_id, author_name, from_officer, body, created_at)
  select r.id, r.decided_by, coalesce(p.full_name, 'SC Officer'), true, r.reply, coalesce(r.decided_at, now()) from public.officer_requests r left join public.profiles p on p.id = r.decided_by
  where r.kind = 'issue' and r.status = 'answered' and r.reply is not null;
update public.officer_requests set status = 'solved', owner_id = decided_by, first_reply_at = decided_at, reply = null where kind = 'issue' and status = 'answered';

drop function public.send_request(text, text, text, numeric, text, date);
create or replace function public.send_request(p_kind text, p_title text, p_details text, p_needed_by date default null, p_urgent boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare me public.profiles; v uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or not public.is_active_member() or me.committee_id is null then raise exception 'Join a committee first.' using errcode = '42501'; end if;
  if p_kind not in ('speaker', 'issue', 'idea') then raise exception 'Pick what this is about.' using errcode = 'P0001'; end if;
  if p_kind = 'speaker' and not public.is_committee_admin() then raise exception 'Your chair or secretary sends this one.' using errcode = 'P0001'; end if;
  if (select count(*) from public.officer_requests where author_id = me.id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That is a lot of requests for one day. Send the rest tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.officer_requests (committee_id, author_id, author_name, kind, title, details, needed_by, urgent)
  values (me.committee_id, me.id, me.full_name, p_kind, trim(p_title), trim(p_details), p_needed_by, p_kind = 'issue' and coalesce(p_urgent, false))
  returning id into v;
  perform public.note_in_audit('request.sent', 'officer_request', v, me.committee_id, me.id, jsonb_build_object('kind', p_kind, 'title', case when p_kind <> 'issue' then trim(p_title) end));
  return v;
end $$;

create or replace function public.withdraw_request(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.officer_requests;
begin
  select * into r from public.officer_requests where id = p_request and author_id = auth.uid() for update;
  if not found then raise exception 'Only the person who sent it can take it back.' using errcode = '42501'; end if;
  if r.status not in ('open', 'looking', 'waiting') then raise exception 'This has already been answered.' using errcode = 'P0001'; end if;
  update public.officer_requests set status = 'withdrawn' where id = r.id;
  perform public.note_in_audit('request.withdrawn', 'officer_request', r.id, r.committee_id, r.author_id, jsonb_build_object('kind', r.kind));
end $$;

create or replace function public.answer_request(p_request uuid, p_status text, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.officer_requests; v_reply text := nullif(trim(coalesce(p_reply, '')), '');
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can answer requests.' using errcode = '42501'; end if;
  select * into r from public.officer_requests where id = p_request for update;
  if not found or r.status = 'withdrawn' then raise exception 'This request was taken back.' using errcode = 'P0001'; end if;
  if r.author_id = auth.uid() then raise exception 'Another SC Officer has to answer your own request.' using errcode = 'P0001'; end if;
  if r.status <> 'open' then raise exception 'This has already been answered.' using errcode = 'P0001'; end if;
  if not (p_status = 'answered' and r.kind = 'idea' or p_status in ('approved', 'declined') and r.kind in ('speaker', 'funding')) then
    raise exception 'That answer does not fit this request.' using errcode = 'P0001';
  end if;
  if p_status <> 'approved' and v_reply is null then raise exception 'Write a reply, so they know why.' using errcode = 'P0001'; end if;
  update public.officer_requests set status = p_status, reply = v_reply, decided_by = auth.uid(), decided_at = now() where id = r.id;
  perform public.note_in_audit('request.' || p_status, 'officer_request', r.id, r.committee_id, r.author_id, jsonb_build_object('kind', r.kind, 'title', r.title));
end $$;

/** An officer takes an issue, or hands it to another officer. */
create or replace function public.take_issue(p_request uuid, p_owner uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.officer_requests; v_owner uuid := coalesce(p_owner, auth.uid());
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers take an issue.' using errcode = '42501'; end if;
  select * into r from public.officer_requests where id = p_request and kind = 'issue' for update;
  if not found or r.status in ('withdrawn', 'solved') then raise exception 'This issue is closed.' using errcode = 'P0001'; end if;
  if v_owner = r.author_id then raise exception 'Another SC Officer has to look at it.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = v_owner and platform_role = 'officer' and membership_status = 'active') then raise exception 'Pick an SC Officer.' using errcode = 'P0001'; end if;
  update public.officer_requests set owner_id = v_owner, status = case when status = 'open' then 'looking' else status end where id = r.id;
  perform public.note_in_audit('issue.taken', 'officer_request', r.id, r.committee_id, r.author_id, jsonb_build_object('owner_id', v_owner));
end $$;

/** One conversation. An officer's reply says what happens next; anyone else's puts it back with the officer. */
create or replace function public.reply_issue(p_request uuid, p_body text, p_to text default null)
returns text language plpgsql security definer set search_path = public as $$
declare r public.officer_requests; me public.profiles; v_officer boolean; v_to text; v_body text := nullif(trim(p_body), '');
begin
  select * into me from public.profiles where id = auth.uid();
  select * into r from public.officer_requests where id = p_request and kind = 'issue' for update;
  if not found or me.id is null or not public.is_active_member() then raise exception 'That issue was not found.' using errcode = '42501'; end if;
  v_officer := public.is_sc_officer() and r.author_id is distinct from me.id;
  if not v_officer and r.author_id is distinct from me.id and not (r.committee_id = me.committee_id and public.is_committee_admin()) then raise exception 'That issue was not found.' using errcode = '42501'; end if;
  if r.status = 'withdrawn' then raise exception 'This issue was taken back.' using errcode = 'P0001'; end if;
  if v_officer then
    if p_to not in ('looking', 'waiting', 'solved') or p_to is null then raise exception 'Say what happens next.' using errcode = 'P0001'; end if;
    v_to := p_to;
  else
    v_to := case when p_to = 'solved' then 'solved' when r.owner_id is null then 'open' else 'looking' end;
  end if;
  if v_body is null and (v_officer or v_to <> 'solved') then raise exception 'Write a message.' using errcode = 'P0001'; end if;
  if (select count(*) from public.officer_messages where author_id = me.id and created_at > now() - interval '1 hour') >= 60 then raise exception 'That is a lot of messages. Wait a little.' using errcode = 'P0001'; end if;
  if v_body is not null then
    insert into public.officer_messages (request_id, author_id, author_name, from_officer, body) values (r.id, me.id, me.full_name, v_officer, v_body);
  end if;
  update public.officer_requests set status = v_to,
    owner_id = case when v_officer then coalesce(owner_id, me.id) else owner_id end,
    first_reply_at = case when v_officer then coalesce(first_reply_at, now()) else first_reply_at end,
    decided_by = case when v_to = 'solved' then me.id end, decided_at = case when v_to = 'solved' then now() end
  where id = r.id;
  if v_to is distinct from r.status then perform public.note_in_audit('issue.' || v_to, 'officer_request', r.id, r.committee_id, r.author_id, '{}'::jsonb); end if;
  return v_to;
end $$;

-- Only signed-in people may call these, and the helpers are for the functions above alone.
do $$ declare fn text; begin
  foreach fn in array array[
    'is_money_person()', 'save_rate(text, numeric)', 'set_funding_pot(text, numeric, text)', 'save_funding_request(uuid, jsonb, jsonb)', 'send_funding_request(uuid, text)',
    'withdraw_funding_request(uuid)', 'decide_funding(uuid, text, jsonb, text)', 'funding_received(uuid, date, numeric)', 'report_funding(uuid, text, integer)',
    'review_funding_report(uuid, boolean, numeric, text)', 'send_request(text, text, text, date, boolean)', 'take_issue(uuid, uuid)', 'reply_issue(uuid, text, text)', 'half_label(text)'] loop
    execute format('revoke all on function public.%s from public, anon', fn); execute format('grant execute on function public.%s to authenticated, service_role', fn);
  end loop;
  foreach fn in array array['funding_given(text)', 'say_about_funding(uuid, text, boolean)', 'guard_funding_entry()', 'guard_funding_document()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', fn);
  end loop;
end $$;
