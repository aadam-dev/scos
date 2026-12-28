-- Judging the Awareness Month reports.
--
-- An officer picks the judges and the criteria. Each judge scores the accepted
-- reports from 0 to 5 on every criterion, without seeing anyone else's scores.
-- The result is the judges' average. Officers settle exact ties, add honourable
-- mentions and publish.
--
-- Judges need no account: each has a private link, and only its hash is kept.
-- Their scores are written by judge_score() and judge_comment(), which only the
-- server may call after it has checked the link. Every other write goes through
-- the functions below, which check for an SC officer. No table takes a direct write.

create table public.awareness_judging (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null unique references public.awareness_cycles (id) on delete cascade,
  status text not null default 'setup' check (status in ('setup', 'open', 'review', 'published')),
  criteria jsonb not null,
  winners integer not null default 10 check (winners between 1 and 50),
  closes_at timestamptz,
  -- Reports the panel has put in order because they came out exactly level.
  panel_order uuid[] not null default '{}',
  opened_at timestamptz,
  closed_at timestamptz,
  published_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.awareness_judges (
  id uuid primary key default gen_random_uuid(),
  judging_id uuid not null references public.awareness_judging (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  -- An officer who judges with their own account. Everyone else has a link.
  profile_id uuid references public.profiles (id) on delete cascade,
  -- The committee they belong to, whose report they never see.
  committee_id uuid references public.committees (id) on delete set null,
  link_hash text unique check (link_hash ~ '^[0-9a-f]{64}$'),
  last_seen_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  check (profile_id is null or link_hash is null),
  unique (judging_id, profile_id)
);
create index awareness_judges_judging_idx on public.awareness_judges (judging_id);

create table public.awareness_scores (
  judging_id uuid not null references public.awareness_judging (id) on delete cascade,
  judge_id uuid not null references public.awareness_judges (id) on delete cascade,
  report_id uuid not null references public.awareness_reports (id) on delete cascade,
  scores jsonb not null default '{}'::jsonb,
  comment text check (char_length(comment) <= 1500),
  -- True once every criterion has a score. Only these count.
  complete boolean not null default false,
  -- Scores an officer changed after judging closed, each with its reason.
  changes jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (judge_id, report_id)
);
create index awareness_scores_judging_idx on public.awareness_scores (judging_id, report_id);

create table public.awareness_honours (
  judging_id uuid not null references public.awareness_judging (id) on delete cascade,
  report_id uuid not null references public.awareness_reports (id) on delete cascade,
  citation text not null check (char_length(citation) between 3 and 200),
  primary key (judging_id, report_id)
);

-- The result as published, so later changes elsewhere never rewrite it.
create table public.awareness_results (
  judging_id uuid not null references public.awareness_judging (id) on delete cascade,
  report_id uuid not null references public.awareness_reports (id) on delete cascade,
  committee_id uuid not null references public.committees (id) on delete cascade,
  committee_name text not null,
  place integer not null,
  award text check (award in ('top', 'honourable')),
  citation text,
  total numeric not null,
  judges integer not null,
  averages jsonb not null,
  comments jsonb not null default '[]'::jsonb,
  primary key (judging_id, report_id)
);

alter table public.awareness_judging enable row level security;
alter table public.awareness_judges enable row level security;
alter table public.awareness_scores enable row level security;
alter table public.awareness_honours enable row level security;
alter table public.awareness_results enable row level security;
revoke all on public.awareness_judging, public.awareness_judges, public.awareness_scores, public.awareness_honours, public.awareness_results from public, anon, authenticated;
grant select on public.awareness_judging, public.awareness_scores, public.awareness_honours, public.awareness_results to authenticated;
-- The link's hash stays out of reach, even for officers.
grant select (id, judging_id, name, profile_id, committee_id, last_seen_at, removed_at, created_at) on public.awareness_judges to authenticated;

create policy "judging read" on public.awareness_judging for select to authenticated using ((select public.is_sc_officer()));
create policy "judges read" on public.awareness_judges for select to authenticated using ((select public.is_sc_officer()));
create policy "honours read" on public.awareness_honours for select to authenticated using ((select public.is_sc_officer()));
create policy "results read" on public.awareness_results for select to authenticated using ((select public.is_sc_officer()));
-- Nobody sees a score while judging is open, not even an officer: some officers are judges.
create policy "scores read once closed" on public.awareness_scores for select to authenticated using (
  (select public.is_sc_officer())
  and exists (select 1 from public.awareness_judging g where g.id = judging_id and g.status in ('review', 'published'))
);

/** Two to eight criteria, each with a weight of 1 to 3 and a description for every score from 0 to 5. */
create or replace function public.judging_criteria_ok(p jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare c jsonb;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) not between 2 and 8 then return false; end if;
  for c in select * from jsonb_array_elements(p) loop
    if coalesce(c ->> 'key', '') !~ '^[a-z0-9_]{2,40}$'
      or char_length(coalesce(c ->> 'title', '')) not between 2 and 60
      or char_length(coalesce(c ->> 'about', '')) > 300
      or coalesce(c ->> 'weight', '') !~ '^[1-3]$'
      or jsonb_typeof(c -> 'levels') is distinct from 'array' then return false; end if;
    if jsonb_array_length(c -> 'levels') <> 6
      or exists (select 1 from jsonb_array_elements(c -> 'levels') l where jsonb_typeof(l) <> 'string' or char_length(l #>> '{}') not between 1 and 200) then return false; end if;
  end loop;
  return (select count(distinct x ->> 'key') = count(*) from jsonb_array_elements(p) x);
end $$;
alter table public.awareness_judging add constraint awareness_judging_criteria_ok check (public.judging_criteria_ok(criteria));

/** One line on the audit trail. No committee on it: chairs read theirs, and judging is between the officers. */
create or replace function public.judging_log(p_judging uuid, p_action text, p_actor uuid, p_meta jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (actor_id, action, entity_type, entity_id, source, meta)
  select p_actor, p_action, 'awareness_judging', g.id, 'app', jsonb_build_object('title', c.title) || p_meta
  from public.awareness_judging g join public.awareness_cycles c on c.id = g.cycle_id where g.id = p_judging
$$;

/** The judging, locked against a change half way through. Officers only. */
create or replace function public.judging_for_officer(p_judging uuid)
returns public.awareness_judging language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging;
begin
  if not public.is_sc_officer() then raise exception 'Only SC officers can run the judging.' using errcode = '42501'; end if;
  select * into g from public.awareness_judging where id = p_judging for update;
  if not found then raise exception 'Judging not found.' using errcode = 'P0001'; end if;
  return g;
end $$;

create or replace function public.start_judging(p_cycle uuid, p_criteria jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_sc_officer() then raise exception 'Only SC officers can run the judging.' using errcode = '42501'; end if;
  insert into public.awareness_judging (cycle_id, criteria, created_by) values (p_cycle, p_criteria, auth.uid())
  on conflict (cycle_id) do nothing returning id into v;
  if v is null then select id into v from public.awareness_judging where cycle_id = p_cycle; end if;
  return v;
end $$;

create or replace function public.save_judging_setup(p_judging uuid, p_winners integer, p_closes_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judging_for_officer(p_judging);
begin
  if g.status = 'published' then raise exception 'The results are published. Take them back first.' using errcode = 'P0001'; end if;
  if g.status = 'open' and (p_closes_at is null or p_closes_at <= now()) then raise exception 'Pick a closing time that is still to come.' using errcode = 'P0001'; end if;
  if (g.winners, g.closes_at) is not distinct from (p_winners, p_closes_at) then return; end if;
  update public.awareness_judging set winners = p_winners, closes_at = p_closes_at where id = g.id;
  perform public.judging_log(g.id, 'judging.setup', auth.uid(), jsonb_build_object('winners', p_winners, 'closes_at', p_closes_at));
end $$;

create or replace function public.save_judging_criteria(p_judging uuid, p_criteria jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judging_for_officer(p_judging);
begin
  if exists (select 1 from public.awareness_scores where judging_id = g.id) then
    raise exception 'Scoring has started, so the criteria can no longer change.' using errcode = 'P0001';
  end if;
  if not public.judging_criteria_ok(p_criteria) then
    raise exception 'Check the criteria: each needs a name and a description for every score.' using errcode = 'P0001';
  end if;
  if g.criteria = p_criteria then return; end if;
  update public.awareness_judging set criteria = p_criteria where id = g.id;
  perform public.judging_log(g.id, 'judging.criteria', auth.uid());
end $$;

/** A judge with a link (name and hash), or an officer judging with their own account. */
create or replace function public.add_judge(p_judging uuid, p_name text, p_profile uuid, p_committee uuid, p_link_hash text)
returns uuid language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judging_for_officer(p_judging); v uuid; v_name text := btrim(p_name); v_committee uuid := p_committee;
begin
  if g.status not in ('setup', 'open') then raise exception 'Judging has closed. Reopen it to add a judge.' using errcode = 'P0001'; end if;
  if p_profile is not null then
    select full_name, committee_id into v_name, v_committee from public.profiles
    where id = p_profile and platform_role = 'officer' and membership_status = 'active';
    if not found then raise exception 'Only SC officers can judge with their own account. Give others a link.' using errcode = 'P0001'; end if;
  elsif p_link_hash is null then
    raise exception 'A judge without an account needs a link.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.awareness_judges where judging_id = g.id and removed_at is null and (profile_id = p_profile or lower(name) = lower(v_name))) then
    raise exception 'There is already a judge with that name.' using errcode = 'P0001';
  end if;
  insert into public.awareness_judges (judging_id, name, profile_id, committee_id, link_hash)
  values (g.id, v_name, p_profile, v_committee, case when p_profile is null then p_link_hash end)
  on conflict (judging_id, profile_id) do update set removed_at = null, name = excluded.name, committee_id = excluded.committee_id
  returning id into v;
  -- Someone who has since joined a committee may not keep a score for it.
  delete from public.awareness_scores s using public.awareness_reports r where s.judge_id = v and r.id = s.report_id and r.committee_id = v_committee;
  perform public.judging_log(g.id, 'judging.judge_added', auth.uid(), jsonb_build_object('judge', v_name));
  return v;
end $$;

/** A new link. The old one stops working at once. */
create or replace function public.renew_judge_link(p_judge uuid, p_link_hash text)
returns void language plpgsql security definer set search_path = public as $$
declare j public.awareness_judges; g public.awareness_judging;
begin
  select * into j from public.awareness_judges where id = p_judge;
  g := public.judging_for_officer(j.judging_id);
  if j.profile_id is not null or j.removed_at is not null then raise exception 'This judge has no link to replace.' using errcode = 'P0001'; end if;
  update public.awareness_judges set link_hash = p_link_hash where id = j.id;
  perform public.judging_log(g.id, 'judging.link_renewed', auth.uid(), jsonb_build_object('judge', j.name));
end $$;

/** Takes a judge off the panel: the link dies and their scores stop counting. */
create or replace function public.remove_judge(p_judge uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare j public.awareness_judges; g public.awareness_judging; v_reason text := nullif(btrim(p_reason), '');
begin
  select * into j from public.awareness_judges where id = p_judge;
  g := public.judging_for_officer(j.judging_id);
  if g.status = 'published' then raise exception 'The results are published. Take them back first.' using errcode = 'P0001'; end if;
  if j.removed_at is not null then return; end if;
  if v_reason is null and exists (select 1 from public.awareness_scores where judge_id = j.id) then
    raise exception 'This judge has scored. Say why their scores should not count.' using errcode = 'P0001';
  end if;
  update public.awareness_judges set removed_at = now(), link_hash = null where id = j.id;
  perform public.judging_log(g.id, 'judging.judge_removed', auth.uid(), jsonb_strip_nulls(jsonb_build_object('judge', j.name, 'reason', left(v_reason, 300))));
end $$;

/* ── Scoring: called by the server only, once it has checked the judge ───────── */

create or replace function public.judge_may_score(p_judge uuid, p_report uuid)
returns public.awareness_judging language plpgsql security definer set search_path = public as $$
declare j public.awareness_judges; g public.awareness_judging; v_committee uuid; v_now uuid;
begin
  select * into j from public.awareness_judges where id = p_judge and removed_at is null;
  if not found then raise exception 'This link no longer works.' using errcode = 'P0001'; end if;
  -- Shared, so judges don't wait on each other but closing waits for a score on its way in.
  select * into g from public.awareness_judging where id = j.judging_id for share;
  if g.status <> 'open' or g.closes_at <= now() then raise exception 'Judging has closed.' using errcode = 'P0001'; end if;
  select r.committee_id into v_committee from public.awareness_reports r where r.id = p_report and r.cycle_id = g.cycle_id and r.status = 'accepted';
  if not found then raise exception 'This report is not up for judging.' using errcode = 'P0001'; end if;
  if j.profile_id is not null then
    select committee_id into v_now from public.profiles where id = j.profile_id and platform_role = 'officer' and membership_status = 'active';
    if not found then raise exception 'You are no longer an SC officer.' using errcode = 'P0001'; end if;
  end if;
  if v_committee = j.committee_id or v_committee = v_now then
    raise exception 'You belong to this committee, so you skip its report.' using errcode = 'P0001';
  end if;
  return g;
end $$;

create or replace function public.judge_score(p_judge uuid, p_report uuid, p_key text, p_value integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judge_may_score(p_judge, p_report); v_was boolean; v_now boolean; v_scores jsonb;
begin
  if p_value is null or p_value not between 0 and 5 or not exists (select 1 from jsonb_array_elements(g.criteria) c where c ->> 'key' = p_key) then
    raise exception 'Give each criterion a score from 0 to 5.' using errcode = 'P0001';
  end if;
  insert into public.awareness_scores (judging_id, judge_id, report_id) values (g.id, p_judge, p_report) on conflict do nothing;
  select complete, scores || jsonb_build_object(p_key, p_value) into v_was, v_scores
  from public.awareness_scores where judge_id = p_judge and report_id = p_report for update;
  v_now := not exists (select 1 from jsonb_array_elements(g.criteria) c where not v_scores ? (c ->> 'key'));
  update public.awareness_scores set scores = v_scores, complete = v_now, updated_at = now() where judge_id = p_judge and report_id = p_report;
  if v_now and not v_was then
    perform public.judging_log(g.id, 'judging.scored', j.profile_id, jsonb_build_object('judge', j.name, 'committee', c.name))
    from public.awareness_judges j, public.awareness_reports r join public.committees c on c.id = r.committee_id where j.id = p_judge and r.id = p_report;
  end if;
  return v_now;
end $$;

create or replace function public.judge_comment(p_judge uuid, p_report uuid, p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judge_may_score(p_judge, p_report);
begin
  insert into public.awareness_scores (judging_id, judge_id, report_id, comment) values (g.id, p_judge, p_report, nullif(btrim(p_comment), ''))
  on conflict (judge_id, report_id) do update set comment = excluded.comment, updated_at = now();
end $$;

/* ── The ranking ─────────────────────────────────────────────────────────────── */

/** How far along each judge is and how many full sets each report has: counts, never scores. */
create or replace function public.judging_progress(p_judging uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g public.awareness_judging;
begin
  if not public.is_sc_officer() then raise exception 'Only SC officers can run the judging.' using errcode = '42501'; end if;
  select * into g from public.awareness_judging where id = p_judging;
  return jsonb_build_object(
    'judges', coalesce((select jsonb_object_agg(j.id, jsonb_build_object(
        'done', (select count(*) from public.awareness_scores s where s.judge_id = j.id and s.complete),
        'of', (select count(*) from public.awareness_reports r where r.cycle_id = g.cycle_id and r.status = 'accepted' and r.committee_id is distinct from j.committee_id),
        'started', exists (select 1 from public.awareness_scores s where s.judge_id = j.id)))
      from public.awareness_judges j where j.judging_id = g.id), '{}'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'committee', c.name,
        'scored', (select count(*) from public.awareness_scores s join public.awareness_judges j on j.id = s.judge_id and j.removed_at is null where s.report_id = r.id and s.judging_id = g.id and s.complete)) order by c.name)
      from public.awareness_reports r join public.committees c on c.id = r.committee_id where r.cycle_id = g.cycle_id and r.status = 'accepted'), '[]'::jsonb),
    'started', exists (select 1 from public.awareness_scores s where s.judging_id = g.id));
end $$;

/**
 * Every accepted report in order. The total is the judges' average, so a judge who
 * is missing never pulls one down. Level totals go to the higher first criterion,
 * then the second, then the order the panel gave. `level` numbers each group that is
 * still equal after the criteria; `undecided` marks one the panel has not settled.
 */
create or replace function public.judging_standings(p_judging uuid)
returns table (report_id uuid, committee_id uuid, committee_name text, judges integer, total numeric, averages jsonb, spread numeric, place integer, level integer, level_size integer, undecided boolean)
language plpgsql stable security definer set search_path = public as $$
declare g public.awareness_judging;
begin
  if not public.is_sc_officer() then raise exception 'Only SC officers can run the judging.' using errcode = '42501'; end if;
  select * into g from public.awareness_judging where id = p_judging;
  if g.status not in ('review', 'published') then raise exception 'The ranking shows once judging has closed.' using errcode = 'P0001'; end if;
  return query
  with crit as (
    select c ->> 'key' as k, (c ->> 'weight')::int as w, n from jsonb_array_elements(g.criteria) with ordinality t(c, n)
  ), marks as (
    select s.report_id as rid, s.judge_id, crit.k, crit.w, crit.n, (s.scores ->> crit.k)::numeric as v
    from public.awareness_scores s
    join public.awareness_judges j on j.id = s.judge_id and j.removed_at is null
    cross join crit
    where s.judging_id = g.id and s.complete
  ), sheets as (
    select m.rid, m.judge_id, sum(m.v * m.w) as t from marks m group by 1, 2
  ), totals as (
    select x.rid, count(*)::int as n, round(avg(x.t), 4) as t, max(x.t) - min(x.t) as gap from sheets x group by 1
  ), avgs as (
    select a.rid, jsonb_object_agg(a.k, a.v) as all_avg, max(a.v) filter (where a.n = 1) as a1, max(a.v) filter (where a.n = 2) as a2
    from (select m.rid, m.k, m.n, round(avg(m.v), 4) as v from marks m group by 1, 2, 3) a group by 1
  ), lined as (
    select r.id, r.committee_id as cid, c.name, coalesce(t.n, 0) as n, t.t, coalesce(a.all_avg, '{}'::jsonb) as av, t.gap, a.a1, a.a2, array_position(g.panel_order, r.id) as po
    from public.awareness_reports r
    join public.committees c on c.id = r.committee_id
    left join totals t on t.rid = r.id left join avgs a on a.rid = r.id
    where r.cycle_id = g.cycle_id and r.status = 'accepted'
  )
  select l.id, l.cid, l.name, l.n, l.t, l.av, l.gap,
    case when l.n > 0 then (row_number() over (order by l.t desc nulls last, l.a1 desc nulls last, l.a2 desc nulls last, l.po nulls last, l.name))::int end,
    case when l.n > 0 then (rank() over (order by l.t desc nulls last, l.a1 desc nulls last, l.a2 desc nulls last))::int end,
    (count(*) over (partition by l.t, l.a1, l.a2))::int,
    l.n > 0 and count(*) over (partition by l.t, l.a1, l.a2) > 1 and bool_or(l.po is null) over (partition by l.t, l.a1, l.a2)
  from lined l
  order by 8 nulls last, 3;
end $$;

/** The panel's decision on an exact tie: this report goes first among those level with it. */
create or replace function public.settle_tie(p_judging uuid, p_report uuid)
returns void language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judging_for_officer(p_judging); v_level int; v_group uuid[]; v_name text;
begin
  if g.status <> 'review' then raise exception 'Ties are settled after judging closes and before the results are published.' using errcode = 'P0001'; end if;
  select s.level, s.committee_name into v_level, v_name from public.judging_standings(g.id) s where s.report_id = p_report and s.level_size > 1 and s.level is not null;
  if v_level is null then raise exception 'This report is not level with another.' using errcode = 'P0001'; end if;
  select array_agg(s.report_id order by (s.report_id = p_report) desc, s.place) into v_group from public.judging_standings(g.id) s where s.level = v_level;
  update public.awareness_judging
  set panel_order = (select coalesce(array_agg(x order by n), '{}') from unnest(g.panel_order) with ordinality t(x, n) where x <> all (v_group)) || v_group
  where id = g.id;
  perform public.judging_log(g.id, 'judging.tie_settled', auth.uid(), jsonb_build_object('committee', v_name));
end $$;

/** After closing, a score changes only with a reason, and the reason stays on it. */
create or replace function public.change_judge_score(p_judge uuid, p_report uuid, p_key text, p_value integer, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.awareness_scores; g public.awareness_judging; v_reason text := btrim(coalesce(p_reason, '')); v_crit text; v_meta jsonb;
begin
  select * into s from public.awareness_scores where judge_id = p_judge and report_id = p_report;
  g := public.judging_for_officer(s.judging_id);
  if g.status <> 'review' then raise exception 'Scores can be changed after judging closes and before the results are published.' using errcode = 'P0001'; end if;
  -- Read again now that the judging is locked, so two changes at once both count.
  select * into s from public.awareness_scores where judge_id = p_judge and report_id = p_report;
  select c ->> 'title' into v_crit from jsonb_array_elements(g.criteria) c where c ->> 'key' = p_key;
  if v_crit is null or p_value is null or p_value not between 0 and 5 or not s.complete then raise exception 'Pick a score from 0 to 5.' using errcode = 'P0001'; end if;
  if char_length(v_reason) < 5 then raise exception 'Say why the score is changing.' using errcode = 'P0001'; end if;
  if (s.scores ->> p_key)::int = p_value then raise exception 'That is already the score.' using errcode = 'P0001'; end if;
  v_meta := jsonb_build_object('criterion', v_crit, 'from', (s.scores ->> p_key)::int, 'to', p_value, 'reason', left(v_reason, 300));
  update public.awareness_scores
  set scores = scores || jsonb_build_object(p_key, p_value), changes = changes || jsonb_build_array(v_meta || jsonb_build_object('at', now())), updated_at = now()
  where judge_id = p_judge and report_id = p_report;
  perform public.judging_log(g.id, 'judging.score_changed', auth.uid(), v_meta || jsonb_build_object('judge', j.name, 'committee', c.name))
  from public.awareness_judges j, public.awareness_reports r join public.committees c on c.id = r.committee_id where j.id = p_judge and r.id = p_report;
end $$;

/** Adds or changes an honourable mention. An empty citation takes it away. */
create or replace function public.set_honour(p_judging uuid, p_report uuid, p_citation text)
returns void language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judging_for_officer(p_judging); v text := nullif(btrim(p_citation), ''); r record;
begin
  if g.status <> 'review' then raise exception 'Mentions are chosen after judging closes and before the results are published.' using errcode = 'P0001'; end if;
  select * into r from public.judging_standings(g.id) s where s.report_id = p_report;
  if not found then raise exception 'This report is not up for judging.' using errcode = 'P0001'; end if;
  if v is null then
    delete from public.awareness_honours where judging_id = g.id and report_id = p_report;
  else
    if r.place <= g.winners then raise exception 'This report is already in the top %.', g.winners using errcode = 'P0001'; end if;
    insert into public.awareness_honours values (g.id, p_report, left(v, 200)) on conflict (judging_id, report_id) do update set citation = excluded.citation;
  end if;
  perform public.judging_log(g.id, case when v is null then 'judging.honour_removed' else 'judging.honour' end, auth.uid(), jsonb_strip_nulls(jsonb_build_object('committee', r.committee_name, 'citation', left(v, 200))));
end $$;

create or replace function public.move_judging(p_judging uuid, p_to text, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judging_for_officer(p_judging); v_reason text := nullif(btrim(p_reason), ''); v_missing text;
begin
  if g.status = p_to then return; end if;
  if (g.status, p_to) not in (('setup', 'open'), ('open', 'review'), ('review', 'open'), ('review', 'published'), ('published', 'review')) then
    raise exception 'That step is not possible now. Reload the page.' using errcode = 'P0001';
  end if;
  if (g.status, p_to) in (('review', 'open'), ('published', 'review')) and v_reason is null then
    raise exception 'Say why you are going back a step.' using errcode = 'P0001';
  end if;

  if p_to = 'open' then
    if g.closes_at is null or g.closes_at <= now() then raise exception 'Set a closing time that is still to come.' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.awareness_judges where judging_id = g.id and removed_at is null) then raise exception 'Add at least one judge first.' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.awareness_reports where cycle_id = g.cycle_id and status = 'accepted') then raise exception 'Accept at least one report first.' using errcode = 'P0001'; end if;
  elsif p_to = 'review' and g.status = 'published' then
    delete from public.awareness_results where judging_id = g.id;
  elsif p_to = 'published' then
    select string_agg(s.committee_name, ', ') into v_missing from public.judging_standings(g.id) s where s.judges = 0;
    if v_missing is not null then raise exception 'No judge has finished scoring: %. Reopen judging to score them.', v_missing using errcode = 'P0001'; end if;
    select string_agg(s.committee_name, ', ' order by s.place) into v_missing
    from public.judging_standings(g.id) s where s.undecided and s.level <= g.winners;
    if v_missing is not null then raise exception 'These are exactly level: %. Decide their order first.', v_missing using errcode = 'P0001'; end if;
    insert into public.awareness_results (judging_id, report_id, committee_id, committee_name, place, award, citation, total, judges, averages, comments)
    select g.id, s.report_id, s.committee_id, s.committee_name, s.place,
      case when s.place <= g.winners then 'top' when h.report_id is not null then 'honourable' end,
      case when s.place > g.winners then h.citation end,
      s.total, s.judges, s.averages,
      -- In a fixed but meaningless order, so a comment can't be traced to a judge by its position.
      coalesce((select jsonb_agg(x.comment order by md5(x.comment)) from public.awareness_scores x join public.awareness_judges j on j.id = x.judge_id and j.removed_at is null
        where x.judging_id = g.id and x.report_id = s.report_id and x.complete and x.comment is not null), '[]'::jsonb)
    from public.judging_standings(g.id) s left join public.awareness_honours h on h.judging_id = g.id and h.report_id = s.report_id;
  end if;

  update public.awareness_judging set status = p_to,
    opened_at = case when p_to = 'open' then coalesce(opened_at, now()) else opened_at end,
    closed_at = case when p_to = 'review' then coalesce(closed_at, now()) when p_to = 'open' then null else closed_at end,
    published_at = case when p_to = 'published' then now() end
  where id = g.id;
  perform public.judging_log(g.id, 'judging.' || case
    when p_to = 'open' and g.status = 'setup' then 'opened' when p_to = 'open' then 'reopened'
    when p_to = 'review' and g.status = 'open' then 'closed' when p_to = 'review' then 'taken_back' else 'published' end,
    auth.uid(), jsonb_strip_nulls(jsonb_build_object('reason', left(v_reason, 300))));
end $$;

/**
 * Published results, for anyone active in SCOS: the winners by name, and the
 * caller's own committee in full. A place outside the top is never told: that
 * committee sees its scores, not its rank.
 */
create or replace function public.awareness_results_for_me(p_cycle uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g public.awareness_judging; v_mine uuid := public.current_user_committee_id();
begin
  if not (public.is_active_member() or public.is_sc_officer()) then return null; end if;
  select x.* into g from public.awareness_judging x where x.status = 'published' and (p_cycle is null or x.cycle_id = p_cycle) order by x.published_at desc limit 1;
  if g.id is null then return null; end if;
  return jsonb_build_object(
    'cycle_id', g.cycle_id,
    'title', (select title from public.awareness_cycles where id = g.cycle_id),
    'published_at', g.published_at,
    'winners', g.winners,
    'published', (select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by x.published_at desc) from public.awareness_judging x join public.awareness_cycles c on c.id = x.cycle_id where x.status = 'published'),
    'criteria', (select jsonb_agg(jsonb_build_object('key', c ->> 'key', 'title', c ->> 'title', 'weight', (c ->> 'weight')::int) order by n) from jsonb_array_elements(g.criteria) with ordinality t(c, n)),
    'top', coalesce((select jsonb_agg(jsonb_build_object('place', r.place, 'committee', r.committee_name, 'mine', r.committee_id = v_mine) order by r.place) from public.awareness_results r where r.judging_id = g.id and r.award = 'top'), '[]'::jsonb),
    'honourable', coalesce((select jsonb_agg(jsonb_build_object('committee', r.committee_name, 'citation', r.citation, 'mine', r.committee_id = v_mine) order by r.committee_name) from public.awareness_results r where r.judging_id = g.id and r.award = 'honourable'), '[]'::jsonb),
    'mine', (select jsonb_build_object('award', r.award, 'place', case when r.award = 'top' then r.place end, 'citation', r.citation, 'total', r.total, 'judges', r.judges, 'averages', r.averages, 'comments', r.comments)
      from public.awareness_results r where r.judging_id = g.id and r.committee_id = v_mine));
end $$;

revoke all on function public.judging_criteria_ok(jsonb), public.judging_log(uuid, text, uuid, jsonb), public.judging_for_officer(uuid), public.start_judging(uuid, jsonb),
  public.save_judging_setup(uuid, integer, timestamptz), public.save_judging_criteria(uuid, jsonb), public.add_judge(uuid, text, uuid, uuid, text), public.renew_judge_link(uuid, text),
  public.remove_judge(uuid, text), public.judge_may_score(uuid, uuid), public.judge_score(uuid, uuid, text, integer), public.judge_comment(uuid, uuid, text), public.judging_progress(uuid),
  public.judging_standings(uuid), public.settle_tie(uuid, uuid), public.change_judge_score(uuid, uuid, text, integer, text), public.set_honour(uuid, uuid, text),
  public.move_judging(uuid, text, text), public.awareness_results_for_me(uuid) from public, anon, authenticated;
grant execute on function public.start_judging(uuid, jsonb), public.save_judging_setup(uuid, integer, timestamptz), public.save_judging_criteria(uuid, jsonb),
  public.add_judge(uuid, text, uuid, uuid, text), public.renew_judge_link(uuid, text), public.remove_judge(uuid, text), public.judging_progress(uuid), public.judging_standings(uuid),
  public.settle_tie(uuid, uuid), public.change_judge_score(uuid, uuid, text, integer, text), public.set_honour(uuid, uuid, text), public.move_judging(uuid, text, text),
  public.awareness_results_for_me(uuid) to authenticated;
grant execute on function public.judge_score(uuid, uuid, text, integer), public.judge_comment(uuid, uuid, text) to service_role;
