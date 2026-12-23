import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Meetings M1, end to end by role, on a LOCAL stack only (see awareness.spec.ts):
 * the chair schedules a weekly series, a member answers, the chair moves a
 * meeting (answers reset, members told), cancels one, opens check-in, and the
 * member checks in. RSVP never counts as attendance.
 *
 *   source <local env>; PLAYWRIGHT_BASE_URL=http://localhost:3100 \
 *     E2E_LOCAL=1 npx playwright test e2e/meetings.spec.ts
 */

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url);
const enabled = (process.env.E2E_LOCAL === "1" || process.env.E2E_AWARENESS === "1") && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && Boolean(SERVICE_KEY);

test.describe.configure({ mode: "serial" });
test.skip(!enabled, "Needs E2E_LOCAL=1, a local PLAYWRIGHT_BASE_URL and a local Supabase");

const PERSONA = { member: "Amina Mensah", chair: "Kwame Boateng" } as const;
const title = `E2E planning meeting ${Date.now()}`;
let admin: SupabaseClient;
let ids: string[] = [];
let aminaId = "";

async function signIn(browser: Browser, who: keyof typeof PERSONA): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${PERSONA[who]}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

function localInput(daysAhead: number, hh: number) {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return `${d.toISOString().slice(0, 10)}T${String(hh).padStart(2, "0")}:00`;
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data } = await admin.from("profiles").select("id").eq("full_name", PERSONA.member).single();
  aminaId = data!.id;
});

test("chair schedules a weekly series and the committee is invited", async ({ browser }) => {
  const page = await signIn(browser, "chair");
  await page.goto("/meetings/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Kind of meeting").selectOption("executive");
  await page.getByLabel("Starts").fill(localInput(5, 18));
  await page.getByLabel("Ends (optional)").fill(localInput(5, 19));
  await page.getByText("Online, with a link", { exact: true }).click();
  await page.getByLabel("Meeting link").fill("https://meet.google.com/abc-defg-hij");
  await page.getByLabel("Agenda (one item per line)").fill("Opening\nBudget\nAOB");
  await page.getByText("Weekly", { exact: true }).click();
  await page.getByLabel("How many meetings").fill("3");
  await page.getByRole("button", { name: "Schedule and invite" }).click();
  await expect(page.getByText("3 meetings scheduled and invitations sent.")).toBeVisible({ timeout: 20_000 });

  const { data } = await admin.from("meetings").select("id, status, provider, category, series_id, scheduled_at").eq("title", title).order("scheduled_at");
  expect(data).toHaveLength(3);
  expect(new Set(data!.map((m) => m.series_id)).size).toBe(1);
  expect(data!.every((m) => m.status === "scheduled" && m.provider === "link" && m.category === "executive")).toBe(true);
  expect(new Date(data![1].scheduled_at).getTime() - new Date(data![0].scheduled_at).getTime()).toBe(7 * 86_400_000);
  ids = data!.map((m) => m.id);

  const { count } = await admin.from("notifications").select("id", { count: "exact", head: true }).eq("type", "meeting.invited").eq("recipient_id", aminaId).like("href", `%${ids[0]}%`);
  expect(count).toBe(1);
  await page.context().close();
});

test("member sees the invitation and answers", async ({ browser }) => {
  const page = await signIn(browser, "member");
  await page.goto("/meetings");
  await expect(page.getByText("Waiting for your answer")).toBeVisible();
  await page.goto(`/meetings/${ids[0]}`);
  await page.getByRole("button", { name: "Can't come" }).click();
  await expect(page.getByText("Thanks for letting them know.")).toBeVisible({ timeout: 15_000 });
  const { data } = await admin.from("meeting_participants").select("rsvp").eq("meeting_id", ids[0]).eq("profile_id", aminaId).single();
  expect(data?.rsvp).toBe("declined");
  // The member cannot reach the organiser controls.
  await expect(page.getByRole("button", { name: "Cancel and tell everyone" })).toHaveCount(0);
  // Answer the second one too, to see it reset when moved.
  await page.goto(`/meetings/${ids[1]}`);
  await page.getByRole("button", { name: "I'll be there" }).click();
  await expect(page.getByText("Thanks, you're down as coming.")).toBeVisible({ timeout: 15_000 });
  await page.context().close();
});

test("chair moves one meeting, cancels another, and opens check-in", async ({ browser }) => {
  const page = await signIn(browser, "chair");
  await page.goto(`/meetings/${ids[1]}`);
  await page.getByLabel("Starts", { exact: true }).fill(localInput(13, 17));
  await page.getByLabel("Ends", { exact: true }).fill(localInput(13, 18));
  await page.getByRole("button", { name: "Move and tell everyone" }).click();
  await expect(page.getByText("Moved. Everyone invited has been told.")).toBeVisible({ timeout: 15_000 });
  const { data: moved } = await admin.from("meeting_participants").select("rsvp").eq("meeting_id", ids[1]).eq("profile_id", aminaId).single();
  expect(moved?.rsvp).toBe("pending");
  const { count: told } = await admin.from("notifications").select("id", { count: "exact", head: true }).eq("type", "meeting.changed").eq("recipient_id", aminaId).like("href", `%${ids[1]}%`);
  expect(told).toBe(1);

  await page.goto(`/meetings/${ids[2]}`);
  await page.getByLabel("Reason for cancelling").fill("Clashes with exams");
  await page.getByRole("button", { name: "Cancel and tell everyone" }).click();
  // The page re-renders as cancelled: the organiser panel goes and the banner shows.
  await expect(page.getByText("Cancelled: Clashes with exams")).toBeVisible({ timeout: 15_000 });
  const { data: cancelled } = await admin.from("meetings").select("status, cancelled_reason, cancelled_at").eq("id", ids[2]).single();
  expect(cancelled).toMatchObject({ status: "cancelled", cancelled_reason: "Clashes with exams" });
  expect(cancelled?.cancelled_at).toBeTruthy();

  // A cancelled meeting can't come back.
  const { error } = await admin.from("meetings").update({ status: "scheduled" }).eq("id", ids[2]);
  expect(error?.message).toContain("cannot move from cancelled to scheduled");

  await page.goto(`/meetings/${ids[0]}`);
  await page.getByRole("button", { name: "Open check-in now" }).click();
  await expect(page.locator("main").getByText("Check-in open", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect
    .poll(async () => (await admin.from("meetings").select("status").eq("id", ids[0]).single()).data?.status, { timeout: 15_000 })
    .toBe("open");

  const ics = await page.request.get(`/api/meetings/${ids[0]}/ics`);
  expect(ics.status()).toBe(200);
  const body = await ics.text();
  expect(body).toContain("BEGIN:VEVENT");
  expect(body).toContain(title.slice(0, 20));
  await page.context().close();
});

test("member checks in although they said they couldn't come", async ({ browser }) => {
  const page = await signIn(browser, "member");
  const { count: before } = await admin.from("attendance").select("id", { count: "exact", head: true }).eq("meeting_id", ids[0]);
  expect(before).toBe(0); // the RSVP alone recorded no attendance
  await page.goto("/meetings/live");
  const card = page.locator("div", { has: page.getByText(title, { exact: true }) }).filter({ has: page.getByRole("button", { name: "Mark Present" }) }).last();
  await card.getByRole("button", { name: "Mark Present" }).click();
  await expect
    .poll(async () => (await admin.from("attendance").select("status").eq("meeting_id", ids[0]).eq("member_id", aminaId).maybeSingle()).data?.status, { timeout: 15_000 })
    .toBe("present");
  await page.goto("/meetings/calendar");
  await expect(page.getByText(title).first()).toBeVisible();
  await page.context().close();
});
