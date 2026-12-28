-- Prizes for the top places of an Awareness Month.
--
-- Each round starts from IOU's own table (src/lib/awareness/prizes.ts) and officers
-- can change it until the results are published. Publishing makes one award for each
-- prize. The chair names the members, each person picks from what is offered, an
-- officer confirms it, then marks it sent to IOU and given. SCOS keeps the record;
-- IOU grants the prize.

alter table public.awareness_judging add column prizes jsonb not null default '[
  {"place":1,"chair":["semester_free","ilm_free"],"members":{"count":4,"options":["semester_50","ilm_50"]}},
  {"place":2,"chair":["semester_50","ilm_free"],"members":{"count":3,"options":["semester_30","ilm_30"]}},
  {"place":3,"chair":["semester_50","ilm_free"],"members":{"count":2,"options":["semester_30","ilm_30"]}},
  {"place":4,"chair":["semester_25"],"members":{"count":2,"options":["ilm_30"]}},
  {"place":5,"chair":["semester_25"],"members":{"count":2,"options":["ilm_30"]}},
  {"place":6,"chair":["semester_25"],"members":{"count":1,"options":["ilm_30"]}},
  {"place":7,"chair":["semester_25"],"members":{"count":1,"options":["ilm_30"]}},
  {"place":8,"chair":["certificate"],"members":{"count":3,"options":["certificate"]}},
  {"place":9,"chair":["certificate"],"members":{"count":3,"options":["certificate"]}},
  {"place":10,"chair":["certificate"],"members":{"count":3,"options":["certificate"]}}
]'::jsonb;

create or replace function public.prize_options_ok(p jsonb)
returns boolean language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p) is distinct from 'array' then false else
    jsonb_array_length(p) <= 3
    and (select count(*) = count(distinct x) and coalesce(bool_and(x in ('semester_free', 'semester_50', 'semester_30', 'semester_25', 'ilm_free', 'ilm_50', 'ilm_30', 'certificate')), true)
         from jsonb_array_elements_text(p) x) end
$$;

create or replace function public.prizes_ok(p jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare x jsonb;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 50 then return false; end if;
  for x in select * from jsonb_array_elements(p) loop
    if coalesce(x ->> 'place', '') !~ '^([1-9]|[1-4][0-9]|50)$'
      or coalesce(x #>> '{members,count}', '') !~ '^(1?[0-9]|20)$'
      or not public.prize_options_ok(x -> 'chair')
      or not public.prize_options_ok(x #> '{members,options}')
      or ((x #>> '{members,count}')::int > 0 and jsonb_array_length(x #> '{members,options}') = 0) then return false; end if;
  end loop;
  return (select count(distinct y ->> 'place') = count(*) from jsonb_array_elements(p) y);
end $$;
alter table public.awareness_judging add constraint awareness_judging_prizes_ok check (public.prizes_ok(prizes));

create table public.prize_awards (
  id uuid primary key default gen_random_uuid(),
  judging_id uuid not null references public.awareness_judging (id) on delete cascade,
  -- Winners can't read the judging record, so the Awareness Month is kept here too.
  cycle_id uuid not null references public.awareness_cycles (id) on delete cascade,
  report_id uuid not null,
  committee_id uuid not null references public.committees (id) on delete cascade,
  place integer not null,
  part text not null check (part in ('chair', 'member')),
  slot integer not null,
  options text[] not null,
  profile_id uuid references public.profiles (id) on delete set null,
  -- Kept as it was, so the record still reads right after someone leaves.
  person_name text,
  choice text,
  status text not null default 'named' check (status in ('named', 'confirmed', 'sent', 'given')),
  confirmed_at timestamptz,
  sent_at timestamptz,
  given_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (judging_id, report_id) references public.awareness_results (judging_id, report_id) on delete cascade,
  unique (judging_id, report_id, part, slot),
  check (choice is null or choice = any (options)),
  check (status = 'named' or (choice is not null and person_name is not null))
);
-- One prize for each person from each committee's place.
create unique index prize_awards_person_idx on public.prize_awards (judging_id, report_id, profile_id) where profile_id is not null;
create index prize_awards_committee_idx on public.prize_awards (committee_id);
create index prize_awards_profile_idx on public.prize_awards (profile_id);

alter table public.prize_awards enable row level security;
revoke all on public.prize_awards from public, anon, authenticated;
grant select on public.prize_awards to authenticated;
create policy "awards read" on public.prize_awards for select to authenticated using (
  (select public.is_sc_officer())
  or profile_id = (select auth.uid())
  or (committee_id = (select public.current_user_committee_id()) and (select public.is_committee_admin()))
);

create or replace function public.prize_log(a public.prize_awards, p_action text, p_meta jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (actor_id, action, entity_type, entity_id, committee_id, subject_id, source, meta)
  values (auth.uid(), p_action, 'prize_award', (a).id, (a).committee_id, (a).profile_id, 'app',
    jsonb_strip_nulls(jsonb_build_object('person', (a).person_name, 'place', (a).place, 'choice', (a).choice) || p_meta))
$$;

create or replace function public.save_prizes(p_judging uuid, p_prizes jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare g public.awareness_judging := public.judging_for_officer(p_judging);
begin
  if g.status = 'published' then raise exception 'The results are published, so the prizes are fixed.' using errcode = 'P0001'; end if;
  if not public.prizes_ok(p_prizes) then raise exception 'Check the prizes: each place can appear once, and members need something to win.' using errcode = 'P0001'; end if;
  if g.prizes = p_prizes then return; end if;
  update public.awareness_judging set prizes = p_prizes where id = g.id;
  perform public.judging_log(g.id, 'judging.prizes', auth.uid());
end $$;

/** Publishing a place in the top makes its awards. The chair's goes to whoever chairs the committee now. */
create or replace function public.make_prize_awards()
returns trigger language plpgsql security definer set search_path = public as $$
declare p jsonb; v_cycle uuid; v_chair uuid; v_name text; v_options text[]; n int;
begin
  if new.award is distinct from 'top' then return new; end if;
  select x, g.cycle_id into p, v_cycle from public.awareness_judging g, jsonb_array_elements(g.prizes) x where g.id = new.judging_id and (x ->> 'place')::int = new.place;
  if p is null then return new; end if;
  select array(select jsonb_array_elements_text(p -> 'chair')) into v_options;
  if cardinality(v_options) > 0 then
    select id, full_name into v_chair, v_name from public.profiles
    where committee_id = new.committee_id and role = 'chair' and membership_status = 'active' order by created_at limit 1;
    insert into public.prize_awards (judging_id, cycle_id, report_id, committee_id, place, part, slot, options, profile_id, person_name, choice)
    values (new.judging_id, v_cycle, new.report_id, new.committee_id, new.place, 'chair', 1, v_options, v_chair, v_name, case when cardinality(v_options) = 1 and v_chair is not null then v_options[1] end);
  end if;
  select array(select jsonb_array_elements_text(p #> '{members,options}')) into v_options;
  for n in 1 .. (p #>> '{members,count}')::int loop
    insert into public.prize_awards (judging_id, cycle_id, report_id, committee_id, place, part, slot, options)
    values (new.judging_id, v_cycle, new.report_id, new.committee_id, new.place, 'member', n, v_options);
  end loop;
  return new;
end $$;
create trigger make_prize_awards after insert on public.awareness_results for each row execute function public.make_prize_awards();

/** Results can't be taken back once a prize from them has gone to IOU. */
create or replace function public.keep_sent_prizes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.prize_awards where judging_id = old.judging_id and report_id = old.report_id and status in ('sent', 'given'))
    and exists (select 1 from public.awareness_judging where id = old.judging_id and status = 'published') then
    raise exception 'A prize has already gone to IOU, so these results can''t be taken back.' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger keep_sent_prizes before delete on public.awareness_results for each row execute function public.keep_sent_prizes();

/** The chair says which active member gets a prize. Passing null clears the name. */
create or replace function public.name_prize_member(p_award uuid, p_profile uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.prize_awards; v_name text; v_role text;
begin
  select * into a from public.prize_awards where id = p_award for update;
  if not found or not (public.is_sc_officer() or (a.committee_id = public.current_user_committee_id() and exists (
      select 1 from public.profiles where id = auth.uid() and role = 'chair' and membership_status = 'active'))) then
    raise exception 'Only the chair can name who gets a prize.' using errcode = '42501';
  end if;
  if a.status <> 'named' then raise exception 'This prize is already confirmed.' using errcode = 'P0001'; end if;
  if a.part = 'chair' and not public.is_sc_officer() then raise exception 'Ask an SC Officer to change who gets the chair''s prize.' using errcode = 'P0001'; end if;
  if p_profile is not null then
    select full_name, role into v_name, v_role from public.profiles where id = p_profile and committee_id = a.committee_id and membership_status = 'active';
    if not found then raise exception 'Pick an active member of this committee.' using errcode = 'P0001'; end if;
    if a.part = 'member' and v_role = 'chair' then raise exception 'The chair has a prize of their own.' using errcode = 'P0001'; end if;
    if exists (select 1 from public.prize_awards where judging_id = a.judging_id and report_id = a.report_id and profile_id = p_profile and id <> a.id) then
      raise exception '% already has a prize from this Awareness Month.', v_name using errcode = 'P0001';
    end if;
  end if;
  update public.prize_awards set profile_id = p_profile, person_name = v_name,
    choice = case when p_profile is not null and cardinality(options) = 1 then options[1] end
  where id = a.id returning * into a;
  perform public.prize_log(a, case when p_profile is null then 'prize.cleared' else 'prize.named' end);
end $$;

/** Each person picks their own. */
create or replace function public.choose_prize(p_award uuid, p_choice text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.prize_awards;
begin
  select * into a from public.prize_awards where id = p_award and profile_id = auth.uid() for update;
  if not found or not public.is_active_member() then raise exception 'This prize is not yours to choose.' using errcode = '42501'; end if;
  if a.status <> 'named' then raise exception 'Your prize is already confirmed. Ask an SC Officer to change it.' using errcode = 'P0001'; end if;
  if not (p_choice = any (a.options)) or p_choice is null then raise exception 'Pick one of the prizes offered.' using errcode = 'P0001'; end if;
  if a.choice is not distinct from p_choice then return; end if;
  update public.prize_awards set choice = p_choice where id = a.id returning * into a;
  perform public.prize_log(a, 'prize.chosen');
end $$;

/** An officer confirms, sends and closes a prize, one step at a time. Never their own. */
create or replace function public.move_prize(p_award uuid, p_to text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.prize_awards;
begin
  if not public.is_sc_officer() then raise exception 'Only SC Officers can confirm prizes.' using errcode = '42501'; end if;
  select * into a from public.prize_awards where id = p_award for update;
  if not found then raise exception 'Prize not found.' using errcode = 'P0001'; end if;
  if a.profile_id = auth.uid() then raise exception 'Another SC Officer has to handle your own prize.' using errcode = 'P0001'; end if;
  if a.status = p_to then return; end if;
  if (a.status, p_to) not in (('named', 'confirmed'), ('confirmed', 'named'), ('confirmed', 'sent'), ('sent', 'given')) then
    raise exception 'That step is not possible now. Reload the page.' using errcode = 'P0001';
  end if;
  if a.person_name is null then raise exception 'Nobody is named for this prize yet.' using errcode = 'P0001'; end if;
  if a.choice is null then raise exception '% has not picked a prize yet.', a.person_name using errcode = 'P0001'; end if;
  update public.prize_awards set status = p_to,
    confirmed_at = case p_to when 'confirmed' then now() when 'named' then null else confirmed_at end,
    sent_at = case when p_to = 'sent' then now() else sent_at end,
    given_at = case when p_to = 'given' then now() else given_at end
  where id = a.id returning * into a;
  perform public.prize_log(a, case p_to when 'named' then 'prize.reopened' else 'prize.' || p_to end);
end $$;

revoke all on function public.prize_options_ok(jsonb), public.prizes_ok(jsonb), public.prize_log(public.prize_awards, text, jsonb), public.save_prizes(uuid, jsonb), public.make_prize_awards(),
  public.keep_sent_prizes(), public.name_prize_member(uuid, uuid), public.choose_prize(uuid, text), public.move_prize(uuid, text) from public, anon, authenticated;
grant execute on function public.save_prizes(uuid, jsonb), public.name_prize_member(uuid, uuid), public.choose_prize(uuid, text), public.move_prize(uuid, text) to authenticated;
