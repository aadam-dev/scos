// Loads IOU's list of Student Committees from a private file.
//
//   node scripts/load-committees.mjs <list.csv>          prints the SQL's effect and changes nothing
//   node scripts/load-committees.mjs <list.csv> --sql    prints the SQL, to be piped into psql
//   ... --sql --without-contacts                         the committees only, with no names or addresses.
//                                                        Use this while demo sign-in is on: it lets anyone in as an officer.
//
// The list has people's names and addresses and this repository is public, so the file
// stays outside it. Format: name|title|place|email, with a heading line.
// Nothing is deleted: committees that are not on the list are hidden, unless they are
// Palestine's, Accra's, or have members or records.
import { readFileSync } from "node:fs";
import path from "node:path";

const [file, flag, only] = process.argv.slice(2);
const contacts = only !== "--without-contacts";
if (only && contacts) throw new Error(`Unknown option ${only}.`);
if (!file) throw new Error("Say which file to read.");
if (path.resolve(file).startsWith(path.resolve(import.meta.dirname, "..") + path.sep)) throw new Error("Keep the list outside this repository.");

// Approximate: the main city of each place, until the committees confirm where they meet.
const PLACES = {
  Australia: ["AU", "Sydney", -33.87, 151.21], Bahrain: ["BH", "Manama", 26.23, 50.59], Botswana: ["BW", "Gaborone", -24.63, 25.92], Cameroon: ["CM", "Yaounde", 3.85, 11.5],
  Canada: ["CA", "Toronto", 43.65, -79.38], Denmark: ["DK", "Copenhagen", 55.68, 12.57], eSwatini: ["SZ", "Mbabane", -26.31, 31.14], Ethiopia: ["ET", "Addis Ababa", 9.03, 38.74],
  Fiji: ["FJ", "Suva", -18.14, 178.44], Gambia: ["GM", "Serekunda", 13.44, -16.68], "Gambia (Soma)": ["GM", "Soma", 13.43, -15.53], Germany: ["DE", "Berlin", 52.52, 13.4],
  "Ghana (Eastern Zone)": ["GH", "Koforidua", 6.09, -0.26], "Ghana (Middle Zone)": ["GH", "Kumasi", 6.69, -1.62], "Ghana (Northern Zone)": ["GH", "Tamale", 9.4, -0.84], "Ghana (Western Zone)": ["GH", "Takoradi", 4.9, -1.76],
  "Hong Kong": ["HK", "Hong Kong", 22.32, 114.17], Indonesia: ["ID", "Jakarta", -6.21, 106.85], Italy: ["IT", "Rome", 41.9, 12.5], Jamaica: ["JM", "Kingston", 17.97, -76.79],
  "Kenya (Mombasa)": ["KE", "Mombasa", -4.04, 39.67], Kuwait: ["KW", "Kuwait City", 29.38, 47.99], Liberia: ["LR", "Monrovia", 6.3, -10.8], Maldives: ["MV", "Male", 4.18, 73.51],
  Mozambique: ["MZ", "Maputo", -25.97, 32.57], Nepal: ["NP", "Kathmandu", 27.72, 85.32], "New Zealand": ["NZ", "Auckland", -36.85, 174.76], "Nigeria (Lagos)": ["NG", "Lagos", 6.52, 3.38],
  "Nigeria (North Central)": ["NG", "Abuja", 9.08, 7.4], "Nigeria (North West)": ["NG", "Kano", 12, 8.52], "Nigeria (North East)": ["NG", "Maiduguri", 11.83, 13.15], "Nigeria (Plateau)": ["NG", "Jos", 9.9, 8.86],
  "Nigeria (South West)": ["NG", "Ibadan", 7.38, 3.95], Norway: ["NO", "Oslo", 59.91, 10.75], Oman: ["OM", "Muscat", 23.59, 58.41], "Pakistan (Karachi)": ["PK", "Karachi", 24.86, 67],
  "Pakistan (Lahore)": ["PK", "Lahore", 31.52, 74.36], Philippines: ["PH", "Manila", 14.6, 120.98], Qatar: ["QA", "Doha", 25.29, 51.53], "Saudi Arabia (Eastern regions)": ["SA", "Dammam", 26.42, 50.09],
  "Saudi Arabia (Jeddah)": ["SA", "Jeddah", 21.49, 39.19], "Saudi Arabia (Madinah)": ["SA", "Madinah", 24.52, 39.57], "Saudi Arabia (Riyadh)": ["SA", "Riyadh", 24.71, 46.68], "Sierra Leone": ["SL", "Freetown", 8.47, -13.23],
  Singapore: ["SG", "Singapore", 1.35, 103.82], Somalia: ["SO", "Mogadishu", 2.05, 45.32], "South Africa": ["ZA", "Johannesburg", -26.2, 28.05], Spain: ["ES", "Madrid", 40.42, -3.7],
  "Sri Lanka": ["LK", "Colombo", 6.93, 79.86], Sweden: ["SE", "Stockholm", 59.33, 18.07], Taiwan: ["TW", "Taipei", 25.03, 121.57], Tanzania: ["TZ", "Dar es Salaam", -6.79, 39.21],
  "Trinidad & Tobago": ["TT", "Port of Spain", 10.65, -61.52], Turkey: ["TR", "Istanbul", 41.01, 28.98], UAE: ["AE", "Dubai", 25.2, 55.27], Uganda: ["UG", "Kampala", 0.35, 32.58],
  USA: ["US", "New York", 40.71, -74.01], Zambia: ["ZM", "Lusaka", -15.39, 28.32], "Zambia (Kitwe)": ["ZM", "Kitwe", -12.8, 28.21], Zimbabwe: ["ZW", "Harare", -17.83, 31.05],
};
const FULL = { UAE: "United Arab Emirates", USA: "United States" };

const rows = readFileSync(file, "utf8").trim().split("\n").slice(1).map((line, i) => {
  const [name, title, place, email, extra] = line.split("|").map((x) => x.trim());
  if (!name || !title || !place || !email || extra !== undefined || !email.includes("@")) throw new Error(`Line ${i + 2} is not name|title|place|email.`);
  if (!PLACES[place]) throw new Error(`Line ${i + 2}: no location for "${place}".`);
  return { name, title, place, email: email.toLowerCase(), branch: /^Brothers/.test(title) ? "brothers" : /^Sisters/.test(title) ? "sisters" : "joint" };
});

const committees = new Map();
for (const r of rows) {
  const [cc, city, lat, lon] = PLACES[r.place];
  const [, base, area = null] = /^(.*?)(?: \((.*)\))?$/.exec(r.place);
  const label = [base, area, { brothers: "Brothers", sisters: "Sisters" }[r.branch]].filter(Boolean).join(" ");
  const slug = `${label.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-")}-sc`;
  if (!committees.has(slug)) committees.set(slug, { slug, name: `${label} Student Committee`, cc, city, lat, lon, country: FULL[base] ?? base, area, branch: r.branch, contacts: [] });
  committees.get(slug).contacts.push(r);
}

const q = (v) => (v === null ? "null" : typeof v === "number" ? String(v) : `'${v.replaceAll("'", "''")}'`);
const list = [...committees.values()];
const sql = `begin;
create temp table incoming (slug text, name text, city text, country text, country_code text, lat float8, lon float8, area text, branch text) on commit drop;
insert into incoming values
${list.map((c) => `(${[c.slug, c.name, c.city, c.country, c.cc, c.lat, c.lon, c.area, c.branch].map(q).join(", ")})`).join(",\n")};
${contacts ? `create temp table people_in (slug text, full_name text, title text, email text) on commit drop;
insert into people_in values
${list.flatMap((c) => c.contacts.map((p) => `(${[c.slug, p.name, p.title, p.email].map(q).join(", ")})`)).join(",\n")};` : ""}
insert into public.committees (slug, name, city, country, country_code, lat, lon, area, branch, location, chair_name, secretary_name, semester_start, semester_end, status, is_public, is_active, is_placeholder)
select i.slug, i.name, i.city, i.country, i.country_code, i.lat, i.lon, i.area, i.branch, i.city || ', ' || i.country, 'TBD', 'TBD', d.semester_start, d.semester_end, 'active', true, true, true
from incoming i cross join (select semester_start, semester_end from public.committees group by 1, 2 order by count(*) desc, 1 desc limit 1) d
on conflict (slug) where slug is not null do update set name = excluded.name, country = excluded.country, country_code = excluded.country_code, area = excluded.area, branch = excluded.branch, is_public = true, is_active = true, status = 'active';
${contacts ? `insert into public.committee_contacts (committee_id, full_name, title, email)
select c.id, p.full_name, p.title, p.email from people_in p join public.committees c on c.slug = p.slug
on conflict (committee_id, email) do update set full_name = excluded.full_name, title = excluded.title;` : ""}
update public.committees c set is_public = false, is_active = false
where not exists (select 1 from incoming i where i.slug = c.slug)
  and coalesce(c.country_code, '') <> 'PS' and coalesce(c.slug, '') <> 'accra-sc'
  and not exists (select 1 from public.profiles x where x.committee_id = c.id)
  and not exists (select 1 from public.activities x where x.committee_id = c.id)
  and not exists (select 1 from public.meetings x where x.committee_id = c.id);
select 'on the list' as what, count(*) from incoming i join public.committees c on c.slug = i.slug and c.is_public
union all select 'contacts', count(*) from public.committee_contacts
union all select 'shown in all', count(*) from public.committees where is_public
union all select 'Palestine shown', count(*) from public.committees where is_public and country_code = 'PS'
union all select 'hidden, not deleted', count(*) from public.committees where not is_public;
commit;
`;
if (flag === "--sql") process.stdout.write(sql);
else {
  console.log(`${list.length} committees, ${rows.length} contacts. Nothing was changed.`);
  // An address that names the other branch, or no longer fits its title, is worth asking about.
  const odd = rows.filter((r) => (r.branch !== "sisters" && /[.-]sr\b/.test(r.email)) || (r.branch !== "brothers" && /[.-]br\b/.test(r.email)));
  console.log(`${odd.length} addresses don't match their title:`);
  for (const r of odd) console.log(`  ${r.place}: ${r.title}, ${r.email}`);
}
