-- Same access rules, worked out once per query.
--
-- The rules call "who is this person?" functions (their id, committee, role).
-- Written bare, Postgres calls them again for every row it checks, which cost a
-- chair about half a second on every page. Wrapped in a select they run once.
-- They take no arguments and cannot change during a query, so what each person
-- may see is unchanged.
do $$
declare
  r record;
  q text;
  c text;
  pat constant text := '(?<![A-Za-z0-9_.])(?<!SELECT )((?:auth\.uid|(?:public\.)?(?:current_user_committee_id|current_user_role|is_committee_admin|is_committee_chair_level|is_committee_treasurer|is_active_member|is_sc_officer))\(\))';
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
  loop
    q := regexp_replace(r.qual, pat, '(select \1)', 'g');
    c := regexp_replace(r.with_check, pat, '(select \1)', 'g');
    if q is distinct from r.qual or c is distinct from r.with_check then
      execute format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename)
        || case when q is not null then ' using (' || q || ')' else '' end
        || case when c is not null then ' with check (' || c || ')' else '' end;
    end if;
  end loop;
end
$$;
