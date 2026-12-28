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

const PERSONA = { member: "Amina Mensah", chair: "Kwame Boateng", secretary: "Fatima Diallo" } as const;
const title = `E2E planning meeting ${Date.now()}`;
let admin: SupabaseClient;
let ids: string[] = [];
let aminaId = "";
let kwameId = "";
let fatimaId = "";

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
  const { data } = await admin.from("profiles").select("id, full_name").in("full_name", Object.values(PERSONA));
  const id = (n: string) => data!.find((p) => p.full_name === n)!.id;
  aminaId = id(PERSONA.member);
  kwameId = id(PERSONA.chair);
  fatimaId = id(PERSONA.secretary);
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
  await page.getByLabel("Chairing").selectOption({ label: PERSONA.chair });
  // Fatima takes the minutes for this meeting without holding a committee role.
  await page.getByLabel("Taking minutes").selectOption({ label: PERSONA.secretary });
  await page.getByText("Weekly", { exact: true }).click();
  await page.getByLabel("How many meetings").fill("3");
  await page.getByRole("button", { name: "Schedule and invite" }).click();
  await expect(page.getByText("3 meetings scheduled and invitations sent.")).toBeVisible({ timeout: 20_000 });

  const { data } = await admin.from("meetings").select("id, status, provider, category, series_id, scheduled_at, chair_id, secretary_id").eq("title", title).order("scheduled_at");
  expect(data!.every((m) => m.chair_id === kwameId && m.secretary_id === fatimaId)).toBe(true);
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
  const card = page.locator("section", { has: page.getByText(title, { exact: true }) }).filter({ has: page.getByRole("button", { name: "I'm here" }) }).last();
  await card.getByRole("button", { name: "I'm here" }).click();
  await expect
    .poll(async () => (await admin.from("attendance").select("status").eq("meeting_id", ids[0]).eq("member_id", aminaId).maybeSingle()).data?.status, { timeout: 15_000 })
    .toBe("present");
  // The meeting is a few days ahead, which can be next month.
  const { data: when } = await admin.from("meetings").select("scheduled_at").eq("id", ids[0]).single();
  await page.goto(`/meetings/calendar?month=${when!.scheduled_at.slice(0, 7)}`);
  await expect(page.getByText(title).first()).toBeVisible();
  await page.context().close();
});

// ---------------- M4: register, minutes sign-off, decisions, documents ----------------

test("chair ends the meeting and corrects the register with a reason", async ({ browser }) => {
  const page = await signIn(browser, "chair");
  await page.goto(`/meetings/${ids[0]}`);
  await page.getByRole("button", { name: "End the meeting" }).click();
  await expect.poll(async () => (await admin.from("meetings").select("status").eq("id", ids[0]).single()).data?.status, { timeout: 15_000 }).toBe("completed");

  await page.goto(`/meetings/${ids[0]}/attendance`);
  await expect(page.getByText("1 present")).toBeVisible();
  await page.getByRole("button", { name: "Mark everyone not recorded as absent" }).click();
  await expect(page.getByText(/marked absent/)).toBeVisible({ timeout: 15_000 });

  const row = page.locator("li").filter({ has: page.getByLabel(`Attendance for ${PERSONA.member}`) });
  // A correction can't be sent without a reason (the database refuses one too: meetings_governance_rls.sql).
  await expect(row.getByLabel(`Reason for changing ${PERSONA.member}`)).toHaveAttribute("required", "");
  await row.getByLabel(`Attendance for ${PERSONA.member}`).selectOption("excused");
  await row.getByLabel(`Reason for changing ${PERSONA.member}`).fill("Left after ten minutes for an exam");
  await row.getByRole("button", { name: "Correct" }).click();
  await expect(page.getByText("Corrected. The reason is kept with the record.")).toBeVisible({ timeout: 15_000 });
  const { data: rec } = await admin.from("attendance").select("status, source, correction_reason, recorded_by").eq("meeting_id", ids[0]).eq("member_id", aminaId).single();
  expect(rec).toMatchObject({ status: "excused", source: "manual", correction_reason: "Left after ten minutes for an exam", recorded_by: kwameId });

  const csv = await page.request.get(`/api/meetings/${ids[0]}/attendance`);
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("Left after ten minutes for an exam");
  await page.context().close();
});

test("minute-taker writes the minutes and sends them for sign-off", async ({ browser }) => {
  const page = await signIn(browser, "secretary");
  await page.goto(`/admin/meetings/${ids[0]}/minutes`);
  await page.waitForLoadState("networkidle"); // type only once the form is interactive
  await page.getByRole("heading", { name: /^2\. / }).click(); // each agenda item folds away until it is needed
  await page.locator("#discussion-1").fill("The treasurer presented the visit budget.");
  await page.locator("#decisions-1").fill("- Approve USD 400 for the school visit\n- Treasurer to report monthly");
  await page.locator("#actionItems-1").fill("Fatima to book the bus by Friday");
  await page.locator("#actionOwner-1").selectOption({ label: PERSONA.member });
  await page.locator("#actionDue-1").fill("2027-03-05");
  // What the register already holds is filled in, and nothing goes for sign-off while people are unmarked.
  await expect(page.getByRole("radiogroup", { name: `Attendance for ${PERSONA.member}` }).getByLabel("Excused")).toBeChecked();
  await page.getByRole("radiogroup", { name: `Attendance for ${PERSONA.chair}` }).getByText("Present").click();
  const rest = page.getByRole("button", { name: "Mark the rest absent" });
  if (await rest.isVisible()) await rest.click();
  await page.getByRole("button", { name: "Send to the chair for sign-off" }).click();
  await expect(page.getByText("Sent for sign-off. The chair has been told.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("You wrote these minutes, so someone else signs them off.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign off and publish" })).toHaveCount(0);
  const { count } = await admin.from("notifications").select("id", { count: "exact", head: true }).eq("type", "minutes.submitted").eq("recipient_id", kwameId).like("href", `%${ids[0]}%`);
  expect(count).toBe(1);
  await page.context().close();

  // Members don't see minutes until they are signed off.
  const member = await signIn(browser, "member");
  await member.goto(`/meetings/${ids[0]}`);
  await expect(member.getByText("Minutes are not published yet.")).toBeVisible();
  await expect(member.getByText("Approve USD 400")).toHaveCount(0);
  await member.context().close();
});

test("chair sends the minutes back, then signs off the corrected version", async ({ browser }) => {
  const chair = await signIn(browser, "chair");
  await chair.goto("/meetings");
  await expect(chair.getByText("Minutes to sign off")).toBeVisible();
  await chair.goto(`/admin/meetings/${ids[0]}/minutes`);
  await chair.getByLabel("Or send them back").fill("Say who seconded the budget");
  await chair.getByRole("button", { name: "Send back with this note" }).click();
  await expect(chair.getByText("Sent back with your note.")).toBeVisible({ timeout: 15_000 });

  const sec = await signIn(browser, "secretary");
  await sec.goto(`/admin/meetings/${ids[0]}/minutes`);
  await sec.waitForLoadState("networkidle");
  await expect(sec.getByRole("status").filter({ hasText: "Sent back by Kwame Boateng: Say who seconded the budget" })).toBeVisible();
  await sec.locator("#discussion-1").fill("The treasurer presented the visit budget. Seconded by Amina.");
  await sec.getByRole("button", { name: "Send to the chair for sign-off" }).click();
  await expect(sec.getByText("Sent for sign-off. The chair has been told.")).toBeVisible({ timeout: 15_000 });
  await sec.context().close();

  // Same browser, second visit: must show the resubmitted version, not a stored copy (D-11).
  await chair.goto(`/admin/meetings/${ids[0]}/minutes`);
  await expect(chair.getByText(/version 2/).first()).toBeVisible();
  await chair.getByRole("button", { name: "Sign off and publish" }).click();
  await expect(chair.getByText("Minutes signed off and published. 2 decisions recorded, 1 task added to Planning.")).toBeVisible({ timeout: 20_000 });

  const { data: m } = await admin.from("meeting_minutes").select("status, version, approved_by, prepared_by").eq("meeting_id", ids[0]).single();
  expect(m).toMatchObject({ status: "published", version: 2, approved_by: kwameId, prepared_by: fatimaId });
  const { data: body } = await admin.from("meeting_minutes").select("structured_minutes").eq("meeting_id", ids[0]).single();
  expect(JSON.stringify(body!.structured_minutes)).toContain("Seconded by Amina.");
  const { data: res } = await admin.from("meeting_resolutions").select("id, agenda_order, seq, text").eq("meeting_id", ids[0]).order("seq");
  expect(res!.map((r) => `${r.agenda_order}.${r.seq} ${r.text}`)).toEqual(["2.1 Approve USD 400 for the school visit", "2.2 Treasurer to report monthly"]);
  const { data: task } = await admin.from("planning_items").select("resolution_id, description, owner_id, target_date").eq("source_meeting_id", ids[0]).single();
  expect(task).toMatchObject({ resolution_id: res![0].id, owner_id: aminaId, target_date: "2027-03-05" });
  expect(task!.description).toContain("Fatima to book the bus by Friday");
  const { data: history } = await admin.from("meeting_minutes_revisions").select("action").eq("meeting_id", ids[0]).order("created_at");
  expect(history!.map((h) => h.action)).toEqual(["started", "submitted", "returned", "submitted", "published"]);
  await chair.context().close();
});

test("member reads the signed-off minutes, the decisions and the archive, but not the register", async ({ browser }) => {
  const page = await signIn(browser, "member");
  await page.goto(`/meetings/${ids[0]}`);
  await expect(page.getByText("Approve USD 400 for the school visit")).toBeVisible();
  await expect(page.getByText("Seconded by Amina.", { exact: false })).toBeVisible();
  await page.goto("/meetings/resolutions");
  const group = page.locator("section").filter({ has: page.locator(`a[href="/meetings/${ids[0]}"]`) });
  await expect(group.getByText("Approve USD 400 for the school visit")).toBeVisible();
  await expect(group.getByRole("link", { name: "Budget: follow-up" })).toBeVisible();
  await expect(group.getByText("Planned")).toBeVisible();
  const { data: held } = await admin.from("meetings").select("scheduled_at").eq("id", ids[0]).single();
  await page.goto(`/meetings/archive?year=${held!.scheduled_at.slice(0, 4)}`);
  const entry = page.locator("li").filter({ has: page.locator(`a[href="/meetings/${ids[0]}"]`) });
  await expect(entry.getByText("Minutes: signed off")).toBeVisible();
  await expect(entry.getByText(/2 decisions/)).toBeVisible();
  const register = await page.request.get(`/api/meetings/${ids[0]}/attendance`);
  expect(register.status()).toBe(404);
  await page.context().close();
});

test("organiser attaches a document that members can open", async ({ browser }) => {
  const page = await signIn(browser, "chair");
  await page.goto(`/meetings/${ids[1]}`);
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  await page.getByLabel("Add documents").setInputFiles({ name: "budget-2027.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByRole("link", { name: "budget-2027.pdf" })).toBeVisible({ timeout: 20_000 });
  const { data: doc } = await admin.from("documents").select("id, size_bytes, sha256, access").eq("entity_type", "meeting").eq("entity_id", ids[1]).single();
  expect(doc).toMatchObject({ size_bytes: pdf.byteLength, access: "committee" });
  expect(doc!.sha256).toHaveLength(64);
  await page.context().close();

  const member = await signIn(browser, "member");
  await member.goto(`/meetings/${ids[1]}`);
  await expect(member.getByRole("link", { name: "budget-2027.pdf" })).toBeVisible();
  await expect(member.getByRole("button", { name: "Upload" })).toHaveCount(0);
  const file = await member.request.get(`/api/documents/${doc!.id}`);
  expect(file.status()).toBe(200);
  expect((await file.body()).byteLength).toBe(pdf.byteLength);
  await member.context().close();
});
