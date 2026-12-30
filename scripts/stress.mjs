/**
 * Many people at once (UC-L-01 to 04). Made-up data on a local Supabase only: it writes records, so it
 * refuses any other host. Passes when nothing is lost, doubled or oversold and nothing ends in a server
 * error. Times are printed for information.
 *
 *   E2E_LOCAL=1 PLAYWRIGHT_BASE_URL=http://localhost:3177 node scripts/stress.mjs
 */
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const SITE = process.env.PLAYWRIGHT_BASE_URL ?? "";
const local = (u) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
if (process.env.E2E_LOCAL !== "1" || !local(URL_) || !local(SITE)) throw new Error("Local stack only.");

// The same well-known secret every local Supabase starts with. It opens nothing online.
const LOCAL_SECRET = "super-secret-jwt-token-with-at-least-32-characters-long";
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
function as(id) {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 })}`;
  const token = `${body}.${createHmac("sha256", LOCAL_SECRET).update(body).digest("base64url")}`;
  return createClient(URL_, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
}
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const must = async (q) => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };

let failed = 0;
function check(what, ok, detail = "") {
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${detail ? `  (${detail})` : ""}`);
}
/** Runs everything at the same moment. A refusal by a rule is an answer; a 5xx or a dropped call is not. */
async function rush(calls) {
  const took = [], broken = [], refused = [];
  await Promise.all(calls.map(async (call) => {
    const t = performance.now();
    try {
      const { error, status } = await call();
      if (error) (status >= 500 || status === 0 ? broken : refused).push(error.message);
    } catch (e) { broken.push(String(e.message ?? e)); }
    took.push(performance.now() - t);
  }));
  took.sort((a, b) => a - b);
  return { broken, refused, times: `p50 ${Math.round(took[took.length >> 1])} ms, p95 ${Math.round(took[Math.floor(took.length * 0.95)])} ms` };
}
const nobodyBroken = (name, r) => check(`${name}: no server errors`, r.broken.length === 0, r.broken[0] ?? r.times);

const people = await must(admin.from("profiles").select("id, full_name, role, platform_role, committee_id").eq("membership_status", "active"));
const chairs = people.filter((p) => p.role === "chair");
const officer = people.find((p) => p.platform_role === "officer");
const members = people.filter((p) => p.id !== officer.id);
const soon = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const HALF = "2099-S1"; // far away, so it never mixes with the demo's own numbers

// 1. Every chair submits at the deadline, each pressing four times.
{
  const cycle = await must(admin.from("awareness_cycles").insert({ title: "Stress", starts_on: soon, ends_on: soon, deadline: new Date(Date.now() + 36e5).toISOString() }).select("id").single());
  const reports = await must(admin.from("awareness_reports").insert(chairs.map((c) => ({ cycle_id: cycle.id, committee_id: c.committee_id, internal_status: "chair_review" }))).select("id, committee_id"));
  const calls = chairs.flatMap((c) => {
    const db = as(c.id), id = reports.find((r) => r.committee_id === c.committee_id).id;
    return Array.from({ length: 4 }, () => async () => {
      const first = await db.from("awareness_reports").update({ internal_status: "ready" }).eq("id", id);
      return first.error ? first : db.from("awareness_reports").update({ status: "submitted" }).eq("id", id);
    });
  });
  const r = await rush(calls);
  nobodyBroken("Deadline rush", r);
  const after = await must(admin.from("awareness_reports").select("status, submitted_at, chair_approved_by").eq("cycle_id", cycle.id));
  check("Deadline rush: every report arrived, signed off", after.length === chairs.length && after.every((x) => x.status === "submitted" && x.submitted_at && x.chair_approved_by), `${after.filter((x) => x.status === "submitted").length} of ${chairs.length}`);
  await must(admin.from("awareness_cycles").delete().eq("id", cycle.id));
}

// 2. Everyone replies to one event, three times each.
{
  const event = await must(admin.from("events").select("id, committee_id").eq("published", true).limit(1).single());
  const before = await must(admin.from("event_rsvps").select("*").eq("event_id", event.id));
  const r = await rush(members.flatMap((p) => { const db = as(p.id); return ["interested", "cancelled", "going"].map((status) => () => db.from("event_rsvps").upsert({ event_id: event.id, profile_id: p.id, status }, { onConflict: "event_id,profile_id" })); }));
  nobodyBroken("Event replies", r);
  const rows = await must(admin.from("event_rsvps").select("profile_id").eq("event_id", event.id));
  const accepted = r.refused.length === 0;
  check("Event replies: one each", new Set(rows.map((x) => x.profile_id)).size === rows.length && (!accepted || members.every((m) => rows.some((x) => x.profile_id === m.id))), `${rows.length} replies, ${r.refused.length} refused by a rule`);
  await must(admin.from("event_rsvps").delete().eq("event_id", event.id));
  if (before.length) await must(admin.from("event_rsvps").insert(before));
}

// 3. 47 of 50 places are gone and ten more are confirmed at once.
{
  // Only people without this reward already: SCOS gives it once per person.
  const had = new Set((await must(admin.from("reward_claims").select("profile_id"))).map((x) => x.profile_id));
  const claims = await must(admin.from("reward_claims").insert(members.filter((p) => !had.has(p.id)).slice(0, 57).map((p, i) => ({ profile_id: p.id, person_name: p.full_name, committee_id: p.committee_id, stage: 2, reward: "semester_25", half_year: HALF, status: i < 47 ? "confirmed" : "claimed" }))).select("id, status"));
  const db = as(officer.id);
  const r = await rush(claims.filter((c) => c.status === "claimed").map((c) => () => db.rpc("move_reward", { p_claim: c.id, p_to: "confirmed" })));
  nobodyBroken("Last reward places", r);
  const given = await must(admin.from("reward_claims").select("id").eq("half_year", HALF).eq("status", "confirmed"));
  check("Last reward places: exactly 50 given", given.length === 50, `${given.length} given, ${r.refused.length} refused`);
  await must(admin.from("reward_claims").delete().eq("half_year", HALF));
}

// 4. Ten budgets of USD 100 are approved at once against USD 350.
{
  await must(admin.from("funding_pots").insert({ half_year: HALF, amount: 350 }));
  const wanted = await must(admin.from("funding_requests").insert(chairs.concat(chairs).slice(0, 10).map((c, i) => ({ committee_id: c.committee_id, author_id: c.id, sent_by: c.id, author_name: c.full_name, title: `Stress ${i}`, programme_on: soon, half_year: HALF, place: "Hall", audience: "Students", goal: "A made-up programme.", asked: 100, status: "sent" }))).select("id"));
  const lines = await must(admin.from("funding_lines").insert(wanted.map((w) => ({ request_id: w.id, sort: 0, item: "Hall", quantity: 1, unit_cost: 100, usd: 100 }))).select("id, request_id"));
  const db = as(officer.id);
  const r = await rush(wanted.map((w) => () => db.rpc("decide_funding", { p_id: w.id, p_to: "approved", p_lines: { [lines.find((l) => l.request_id === w.id).id]: 100 } })));
  nobodyBroken("Funding", r);
  const yes = await must(admin.from("funding_requests").select("approved").eq("half_year", HALF).eq("status", "approved"));
  check("Funding: never more than there is", yes.length === 3, `${yes.length} of 3 approved, ${r.refused.length} refused`);
  await must(admin.from("funding_requests").delete().eq("half_year", HALF));
  await must(admin.from("funding_pots").delete().eq("half_year", HALF));
}

// 5. One member asks for the same certificate ten times.
{
  const amina = people.find((p) => p.full_name === "Amina Mensah");
  const before = await must(admin.from("certificates").select("id").eq("member_id", amina.id));
  const db = as(amina.id);
  const r = await rush(Array.from({ length: 10 }, () => () => db.rpc("issue_certificate")));
  nobodyBroken("Certificate", r);
  const after = await must(admin.from("certificates").select("id").eq("member_id", amina.id));
  check("Certificate: one, not ten", after.length <= Math.max(1, before.length), `${after.length}`);
}

// 6. Everyone answers one message at once.
{
  const a = await must(admin.from("announcements").insert({ id: randomUUID(), scope: "global", title: "Stress", body: "Are you coming?", ask: "coming", created_by: officer.id, happens_at: new Date(Date.now() + 864e5).toISOString(), published_at: new Date().toISOString() }).select("id").single());
  await must(admin.from("announcement_recipients").insert(members.map((m) => ({ announcement_id: a.id, profile_id: m.id, committee_id: m.committee_id }))));
  const r = await rush(members.map((m) => { const db = as(m.id); return () => db.rpc("reply_announcement", { p_id: a.id, p_reply: "yes" }); }));
  nobodyBroken("Message replies", r);
  const rows = await must(admin.from("announcement_recipients").select("reply").eq("announcement_id", a.id));
  check("Message replies: none lost", rows.filter((x) => x.reply === "yes").length === members.length, `${rows.filter((x) => x.reply === "yes").length} of ${members.length}; ${r.refused[0] ?? "none refused"}`);
  await must(admin.from("announcements").delete().eq("id", a.id));
}

// 7. A crowd on the public pages.
{
  const statuses = [], took = [];
  const until = Date.now() + 20_000;
  await Promise.all(Array.from({ length: 10 }, async (_, i) => {
    for (let n = i; Date.now() < until; n += 1) {
      const t = performance.now();
      statuses.push(await fetch(SITE + ["/", "/login", "/demo", "/committees", "/verify"][n % 5]).then(async (x) => (await x.text(), x.status), () => 0));
      took.push(performance.now() - t);
    }
  }));
  took.sort((a, b) => a - b);
  check("Public pages under a crowd: all answered", statuses.every((s) => s === 200), `${statuses.length} pages, p95 ${Math.round(took[Math.floor(took.length * 0.95)])} ms`);
}

console.log(failed ? `\n${failed} FAILED` : "\nAll passed");
process.exit(failed ? 1 : 0);
