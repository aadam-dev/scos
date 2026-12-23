-- Stage B security hardening (docs/audit/gap-register.md G-03, G-04).
-- A tiny fixed-window rate limiter, callable only by the server (service role)
-- and by signed-in members for their own check-in attempts.

create table if not exists public.rate_limit_hits (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, window_start)
);

alter table public.rate_limit_hits enable row level security;
-- No policies: only security definer functions and the service role touch it.

create index if not exists idx_rate_limit_hits_window on public.rate_limit_hits (window_start);

/**
 * Count one hit in the current window for `bucket` and report whether it is allowed.
 * Returns true when the hit is within `max_hits` per `window_seconds`.
 */
create or replace function public.hit_rate_limit(bucket text, max_hits int, window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / window_seconds) * window_seconds);
  n int;
begin
  insert into public.rate_limit_hits as r (bucket, window_start, hits)
  values (hit_rate_limit.bucket, w, 1)
  -- Name the constraint: the parameter `bucket` would make a column list ambiguous.
  on conflict on constraint rate_limit_hits_pkey do update set hits = r.hits + 1
  returning r.hits into n;

  -- Opportunistic cleanup of windows older than a day.
  delete from public.rate_limit_hits where window_start < now() - interval '1 day';

  return n <= max_hits;
end;
$$;

revoke all on function public.hit_rate_limit(text, int, int) from public, anon;
grant execute on function public.hit_rate_limit(text, int, int) to authenticated, service_role;

comment on function public.hit_rate_limit(text, int, int) is
  'Fixed-window rate limiter. Buckets are namespaced by the caller, e.g. checkin:<meeting>:<member>.';
