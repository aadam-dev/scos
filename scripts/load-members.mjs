// Puts a committee's people on its member list from a private file.
//
//   node scripts/load-members.mjs <list.csv> <committee-slug>          says what it would do and changes nothing
//   node scripts/load-members.mjs <list.csv> <committee-slug> --sql    prints the SQL, to be piped into psql
//
// The list has people's names and addresses and this repository is public, so the file
// stays outside it. Format: name|role|present|email, with a heading line. Emails may be empty.
// Don't load it while demo sign-in is on: anyone could read the names.
// It can be run again: people already on the list are updated, and nobody is removed.
import { readFileSync } from "node:fs";
import path from "node:path";

const [file, slug, flag] = process.argv.slice(2);
if (!file || !slug || (flag && flag !== "--sql")) throw new Error("Say which file and which committee, then --sql to print the SQL.");
if (path.resolve(file).startsWith(path.resolve(import.meta.dirname, "..") + path.sep)) throw new Error("Keep the list outside this repository.");
if (!/^[a-z0-9-]+$/.test(slug)) throw new Error("That is not a committee's short name.");

const ROLES = {
  chairman: ["chair", "none"], chairperson: ["chair", "none"], "vice chairman": ["member", "vice_chair"], "vice chairperson": ["member", "vice_chair"],
  secretary: ["secretary", "none"], "assistant secretary": ["member", "assistant_secretary"], treasurer: ["member", "treasurer"], "assistant treasurer": ["member", "assistant_treasurer"],
  "students outreach officer": ["member", "outreach"], "events officer": ["member", "events"], "it support": ["member", "it"], "general member": ["member", "none"],
};
const people = readFileSync(file, "utf8").trim().split(/\r?\n/).slice(1).map((line, i) => {
  const [name, role, , email = ""] = line.split("|").map((v) => v.trim());
  const as = ROLES[role?.toLowerCase()];
  if (!name || !as) throw new Error(`Line ${i + 2}: a name is missing or the role is not known.`);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error(`Line ${i + 2}: that email does not look right.`);
  return { name, role: as[0], position: as[1], email: email.toLowerCase() };
});
for (const key of ["name", "email"]) {
  const seen = people.map((p) => p[key].toLowerCase()).filter(Boolean);
  if (new Set(seen).size !== seen.length) throw new Error(`The same ${key} is on the list twice.`);
}

if (flag !== "--sql") {
  console.log(`${people.length} people for ${slug}, ${people.filter((p) => p.email).length} with an email, ${people.filter((p) => p.role === "chair").length} chair. Nothing was changed.`);
} else {
  const q = (v) => (v ? `'${v.replaceAll("'", "''")}'` : "null");
  console.log(`begin;
create temp table people_in (name text, email text, role public.committee_role, pos public.committee_position) on commit drop;
insert into people_in values
${people.map((p) => `(${q(p.name)}, ${q(p.email)}, ${q(p.role)}, ${q(p.position)})`).join(",\n")};
do $$ begin if not exists (select 1 from public.committees where slug = ${q(slug)}) then raise exception 'No such committee.'; end if; end $$;
update public.committee_roster r set email = coalesce(i.email, r.email), suggested_role = i.role, "position" = i.pos
  from people_in i, public.committees c
  where c.slug = ${q(slug)} and r.committee_id = c.id and r.status = 'invited' and lower(r.full_name) = lower(i.name);
insert into public.committee_roster (committee_id, full_name, email, suggested_role, "position")
  select c.id, i.name, i.email, i.role, i.pos from people_in i join public.committees c on c.slug = ${q(slug)}
  where not exists (select 1 from public.committee_roster r where r.committee_id = c.id and (lower(r.full_name) = lower(i.name) or lower(r.email) = i.email));
select 'still to join', count(*), 'with an email', count(r.email) from public.committee_roster r join public.committees c on c.id = r.committee_id where c.slug = ${q(slug)} and r.status = 'invited';
commit;`);
}
