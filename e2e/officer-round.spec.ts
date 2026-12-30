import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// What the officer's test round found. Local stack only; it tidies up after itself.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.setTimeout(120_000);

const mark = `E2E officer ${Date.now()}`;
let admin: SupabaseClient;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function persona(browser: Browser, who: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${who}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
  return page;
}
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

test.beforeAll(() => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
});
test.afterAll(async () => {
  if (!admin) return;
  await admin.from("rep_meetings").delete().like("title", `${mark}%`);
  await admin.from("announcements").delete().like("title", `${mark}%`);
  await admin.from("notifications").delete().like("title", `%${mark}%`);
  await admin.from("funding_requests").delete().like("title", `${mark}%`);
});

test("an All Rep meeting is planned ahead, changed, and removed only after asking", async ({ browser }) => {
  const page = await persona(browser, "Sister Noor");
  await open(page, "/officer/all-rep");
  await page.getByLabel("Name").fill(`${mark} meeting`);
  await page.getByLabel("Day").evaluate((e: HTMLInputElement) => e.removeAttribute("min"));
  await page.getByLabel("Day").fill(day(-20));
  await page.getByLabel("Time (GMT)").fill("15:00");
  await page.getByRole("button", { name: "Plan the meeting" }).click();
  await expect(page.getByText("Pick a day and time that are still to come.")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Day").fill(day(25));
  await page.getByRole("button", { name: "Plan the meeting" }).click();
  await expect(page.getByText("Planned. Every member has been told.")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: `Change ${mark} meeting` }).click();
  const change = page.getByRole("dialog");
  await change.getByLabel("Time (GMT)").fill("16:30");
  await change.getByRole("button", { name: "Save the changes" }).click();
  await expect(change.getByText("Saved. Every member has been told the new time.")).toBeVisible({ timeout: 30_000 });
  const { data } = await admin.from("rep_meetings").select("starts_at").eq("title", `${mark} meeting`).single();
  expect(new Date(data!.starts_at).toISOString()).toBe(`${day(25)}T16:30:00.000Z`);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: `Remove ${mark} meeting` }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("heading", { name: `${mark} meeting`, exact: true })).toBeVisible();
  await page.getByRole("button", { name: `Remove ${mark} meeting` }).click();
  await page.getByRole("button", { name: "Remove the meeting" }).click();
  await expect(page.getByRole("heading", { name: `${mark} meeting`, exact: true })).toHaveCount(0, { timeout: 30_000 });
});

test("more time never means less", async ({ browser }) => {
  const { data: cycle } = await admin.from("awareness_cycles").select("id, deadline").order("created_at", { ascending: false }).limit(1).single();
  const { data: report } = await admin.from("awareness_reports").select("id, deadline_override, committees(name)").eq("cycle_id", cycle!.id).eq("status", "draft").is("deadline_override", null).limit(1).single();
  const name = (report as unknown as { committees: { name: string } }).committees.name;
  const page = await persona(browser, "Sister Noor");
  await open(page, "/officer/awareness");
  await page.getByRole("button", { name: `Give ${name} more time` }).click();
  const box = page.getByRole("dialog");
  await box.getByLabel("New last day").evaluate((e: HTMLInputElement) => e.removeAttribute("min"));
  await box.getByLabel("New last day").fill(day(1));
  await box.getByRole("button", { name: "Give more time" }).click();
  await expect(box.getByText("Pick a day after the current deadline")).toBeVisible({ timeout: 20_000 });
  expect((await admin.from("awareness_reports").select("deadline_override").eq("id", report!.id).single()).data!.deadline_override).toBeNull();
});

test("an officer can decide without waiting for an answer", async ({ browser }) => {
  const { data: chair } = await admin.from("profiles").select("id, committee_id, full_name").eq("email", "kwame.boateng@demo.scos.app").single();
  const id = crypto.randomUUID();
  await admin.from("funding_requests").insert({ id, committee_id: chair!.committee_id, author_id: chair!.id, author_name: chair!.full_name, title: `${mark} budget`, programme_on: day(5), half_year: `${day(5).slice(0, 4)}-S${Number(day(5).slice(5, 7)) <= 6 ? 1 : 2}`, place: "Hall", audience: "Students", goal: "An answer in time", asked: 10, status: "question", sent_by: chair!.id, sent_at: new Date().toISOString() });
  await admin.from("funding_lines").insert({ request_id: id, sort: 1, item: "Hall", quantity: 1, unit_cost: 10, usd: 10 });
  const page = await persona(browser, "Sister Noor");
  await open(page, `/officer/funding/${id}`);
  await expect(page.getByRole("heading", { name: "Waiting for their answer" })).toBeVisible();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect.poll(async () => (await admin.from("funding_requests").select("status").eq("id", id).single()).data!.status, { timeout: 20_000 }).toBe("approved");
});

test("a note being written goes along with the answer", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  const { data: me } = await admin.from("profiles").select("id, committee_id").eq("email", "amina.mensah@demo.scos.app").single();
  const { data: noor } = await admin.from("profiles").select("id").eq("platform_role", "officer").limit(1).single();
  const id = crypto.randomUUID();
  const made = await admin.from("announcements").insert({ id, title: `${mark} webinar`, body: "Join us.", ask: "coming", scope: "global", audience: "everyone", published_at: new Date().toISOString(), created_by: noor!.id });
  expect(made.error).toBeNull();
  await admin.from("announcement_recipients").upsert({ announcement_id: id, profile_id: me!.id, committee_id: me!.committee_id, reply: "yes", replied_at: new Date().toISOString() });
  await open(page, `/announcements/${id}`);
  await page.getByLabel("Add a note (optional)").fill("My train is late");
  await page.getByRole("button", { name: "Maybe" }).click();
  await expect(page.getByRole("button", { name: "Maybe" })).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await expect(page.getByLabel("Add a note (optional)")).toHaveValue("My train is late");
});

test("a quiet committee comes with someone to call", async ({ browser }) => {
  const page = await persona(browser, "Sister Noor");
  const { data } = await admin.from("committees").select("slug").eq("city", "Cairo").limit(1).single();
  await open(page, `/officer/committees?c=${data!.slug}`);
  await expect(page.getByRole("heading", { name: "Who to talk to" })).toBeVisible();
  await expect(page.locator('a[href^="mailto:"]').first()).toBeVisible();
});
