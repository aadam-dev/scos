-- Committees are in many countries, so every amount is in US dollars and can be compared and added up.
-- "not valid" leaves anything already recorded as it was written: SCOS never guesses an exchange rate.
alter table public.finance_entries alter column currency set default 'USD';
alter table public.finance_entries add constraint finance_entries_usd check (currency = 'USD') not valid;
alter table public.officer_requests add constraint officer_requests_usd check (currency is null or currency = 'USD') not valid;
