import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Regular meetings, on a LOCAL stack only: the chair sets the day, SCOS makes the
 * meetings once, a change moves them, and SCOS keeps asking about a meeting until
 * someone answers. The timed job is run here by hand, as Vercel would.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const CRON = process.env.CRON_SECRET ?? process.env.SCOS_CRON_SECRET ?? "";
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url);

test.describe.configure({ mode: "serial" });
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY && CRON), "Needs E2E_LOCAL=1, a local stack and CRON_SECRET");

const NAME = { member: "Amina Mensah", chair: "Kwame Boateng", officer: "Sister Noor" } as const;
const title = `E2E monthly ${Date.now()}`;
const HOUR = 3_600_000;
let admin: SupabaseClient;
let committee = "";
let kwame = "";
let before: Record<string, unknown> | null = null;
let released: { id: string; plan_date: string }[] = [];
const made: string[] = [];

async function signIn(browser: Browser, who: keyof typeof NAME, phone = false): Promise<Page> {
  const page = await (await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {})).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${NAME[who]}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}
const planned = async () => (await admin.from("meetings").select("id, scheduled_at, plan_date, status, agenda_items").eq("title", title).not("plan_date", "is", null).order("scheduled_at")).data!;
const cron = (path: string) => fetch(`${BASE_URL}/api/cron/${path}`, { headers: { authorization: `Bearer ${CRON}` } });
/** A meeting whose time is over. */
async function past(name: string, hoursAgo: number, extra: Record<string, unknown> = {}) {
  const start = Date.now() - hoursAgo * HOUR;
  const { data, error } = await admin.from("meetings").insert({ committee_id: committee, title: name, scheduled_at: new Date(start).toISOString(), ends_at: new Date(start + HOUR).toISOString(), status: "scheduled", provider: "in_person", location: "Hall", chair_id: kwame, created_by: kwame, ...extra }).select("id").single();
  expect(error).toBeNull();
  made.push(data!.id);
  return data!.id as string;
}
const told = async (type: string, id: string) => (await admin.from("notifications").select("id", { count: "exact", head: true }).eq("type", type).eq("recipient_id", kwame).like("href", `%${id}%`)).count;

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data } = await admin.from("profiles").select("id, committee_id").eq("full_name", NAME.chair).single();
  kwame = data!.id;
  committee = data!.committee_id;
  // Put the demo's own schedule aside, and give it back at the end.
  before = (await admin.from("committee_meeting_plans").select("*").eq("committee_id", committee).maybeSingle()).data;
  released = (await admin.from("meetings").select("id, plan_date").eq("committee_id", committee).not("plan_date", "is", null)).data ?? [];
  if (released.length) await admin.from("meetings").update({ plan_date: null }).in("id", released.map((r) => r.id));
  await admin.from("committee_meeting_plans").delete().eq("committee_id", committee);
});
test.afterAll(async () => {
  if (!admin || !committee) return;
  await admin.from("meetings").delete().eq("title", title);
  if (made.length) await admin.from("meetings").delete().in("id", made);
  await admin.from("committee_meeting_plans").delete().eq("committee_id", committee);
  if (before) await admin.from("committee_meeting_plans").insert(before);
  for (const r of released) await admin.from("meetings").update({ plan_date: r.plan_date }).eq("id", r.id);
});

test("the chair is asked to set a day, and setting it fills the calendar", async ({ browser }) => {
  const page = await signIn(browser, "chair");
  await page.goto("/meetings");
  await page.getByRole("link", { name: "Choose our day" }).click();
  await page.waitForURL("**/meetings/regular");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Which one").selectOption({ label: "Last" });
  await page.getByLabel("Day", { exact: true }).selectOption({ label: "Friday" });
  await page.getByLabel("Starts at").fill("17:15");
  await page.getByLabel("Name of the meeting").fill(title);
  await page.getByLabel("Place").fill("Room 12");
  await expect(page.getByText("The last Friday of every month at 17:15.")).toBeVisible();
  await page.getByRole("textbox", { name: / is about$/ }).first().fill("Plan the Awareness Month");
  await page.getByRole("button", { name: "Set our meeting day" }).click();
  await expect(page.getByText(/^Saved\. \d added to the calendar and everyone invited\.$/)).toBeVisible({ timeout: 20_000 });
  const rows = await planned();
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.every((r) => new Date(r.scheduled_at).getUTCDay() === 5 && r.scheduled_at.includes("T17:15"))).toBe(true);
  expect(JSON.stringify(rows[0].agenda_items)).toContain("Plan the Awareness Month");
  await page.context().close();
});

test("the daily job never makes a date twice, or brings back one that was cancelled", async () => {
  const rows = await planned();
  await admin.from("meetings").update({ status: "cancelled", cancelled_reason: "Exam week" }).eq("id", rows[0].id);
  for (let i = 0; i < 2; i++) expect((await cron("meetings")).status).toBe(200);
  const after = await planned();
  expect(after.filter((r) => r.plan_date === rows[0].plan_date)).toHaveLength(1);
  expect(after.length).toBe(rows.length);
});

test("changing the time moves what is in the calendar and tells everyone", async ({ browser }) => {
  const page = await signIn(browser, "chair");
  await page.goto("/meetings/regular");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Starts at").fill("19:00");
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible({ timeout: 20_000 });
  const live = (await planned()).filter((r) => r.status === "scheduled");
  expect(live.length).toBeGreaterThan(0);
  expect(live.every((r) => r.scheduled_at.includes("T19:00"))).toBe(true);
  // Saving something else leaves a meeting that was moved by hand where it is.
  const moved = new Date(Date.parse(live[0].scheduled_at) + 26 * HOUR).toISOString();
  await admin.from("meetings").update({ scheduled_at: moved, ends_at: null }).eq("id", live[0].id);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Agenda for every meeting (one item per line)").fill("Opening\nNext meeting");
  await page.getByRole("button", { name: "Save the changes" }).click();
  await expect(page.getByText(/^Saved\./)).toBeVisible({ timeout: 20_000 });
  const { data } = await admin.from("meetings").select("scheduled_at").eq("id", live[0].id).single();
  expect(Date.parse(data!.scheduled_at)).toBe(Date.parse(moved));
  await page.context().close();
});

test("a member can read the day but not set it, and another committee's is out of reach", async ({ browser }) => {
  const page = await signIn(browser, "member", true);
  await page.goto("/meetings/regular");
  await expect(page.getByText(/The last Friday of every month at 19:00/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Save the changes|Set our meeting day/ })).toHaveCount(0);
  await page.context().close();
  const visitor = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  expect((await visitor.from("committee_meeting_plans").select("committee_id")).data ?? []).toHaveLength(0);
  expect((await visitor.rpc("meeting_rhythm")).error).not.toBeNull();
  expect((await visitor.rpc("meetings_to_chase")).error).not.toBeNull();
});

test("SCOS asks once at the start, and once per turn about a meeting nobody answered for", async () => {
  const starting = await past(`E2E starting ${Date.now()}`, 0.05);
  const unanswered = await past(`E2E unanswered ${Date.now()}`, 30);
  expect((await cron("meeting-prompts")).status).toBe(200);
  expect((await cron("meeting-prompts")).status).toBe(200);
  expect(await told("meeting.start", starting)).toBe(1);
  const hour = new Date().getUTCHours();
  if (hour >= 8 && hour < 21) {
    expect(await told("meeting.confirm", unanswered)).toBe(1);
    // A day later it asks again.
    await admin.from("meeting_chases").update({ last_at: new Date(Date.now() - 24 * HOUR).toISOString() }).eq("meeting_id", unanswered);
    await cron("meeting-prompts");
    expect(await told("meeting.confirm", unanswered)).toBe(2);
  }
  expect((await fetch(`${BASE_URL}/api/cron/meeting-prompts`)).status).toBe(403);
});

test("saying it didn't happen needs a reason, and ends the reminders", async ({ browser }) => {
  const name = `E2E missed ${Date.now()}`;
  const id = await past(name, 50);
  const page = await signIn(browser, "chair", true);
  await page.goto(`/meetings/${id}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `No, ${name} didn't take place` }).click();
  await page.getByLabel("Why not?").fill("Most members had exams");
  await page.getByRole("button", { name: "Save the reason" }).click();
  await expect(page.getByText("This meeting didn't take place: Most members had exams")).toBeVisible({ timeout: 20_000 });
  const { data } = await admin.rpc("meetings_to_chase");
  expect((data as { meeting_id: string }[]).some((r) => r.meeting_id === id)).toBe(false);
  await page.context().close();

  const officer = await signIn(browser, "officer");
  await officer.goto("/officer/meetings");
  await expect(officer.getByText("Most members had exams").first()).toBeVisible();
  await officer.context().close();
});

test("saying yes opens the template, with attendance and the usual order of business", async ({ browser }) => {
  const name = `E2E held ${Date.now()}`;
  const id = await past(name, 26);
  const page = await signIn(browser, "chair");
  await page.goto("/meetings");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `Yes, ${name} took place. Write the minutes` }).click();
  await page.waitForURL(`**/admin/meetings/${id}/minutes**`);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Who came" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "1. Opening and attendance" })).toBeVisible();
  await page.locator("#discussion-0").fill("Opened on time.");
  await page.getByRole("button", { name: "Send to the chair for sign-off" }).click();
  await expect(page.getByText(/^Draft saved\. Say who came first: \d+ (person is|people are) not marked yet\.$/)).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState("networkidle");
  await page.getByRole("radiogroup", { name: `Attendance for ${NAME.member}` }).getByText("Present").click();
  await page.getByRole("button", { name: "Mark the rest absent" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible({ timeout: 20_000 });
  const { data } = await admin.from("attendance").select("status").eq("meeting_id", id);
  expect(data!.filter((a) => a.status === "present")).toHaveLength(1);
  expect(data!.length).toBeGreaterThan(1);
  await expect(page.locator("#discussion-0")).toHaveValue("Opened on time.");
  await page.context().close();
});
