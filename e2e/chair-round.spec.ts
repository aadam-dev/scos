import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// What the chair's test round found: refused forms that wiped, two people writing over each other,
// events that never went out, and marks that couldn't be put back. Local stack only; it tidies up after itself.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");

const mark = `E2E chair ${Date.now()}`;
let admin: SupabaseClient;
let home: string;
let kwame: string;

async function persona(browser: Browser, name = "Kwame Boateng"): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}
const local = (days: number, hour: string) => `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T${hour}`;

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data } = await admin.from("profiles").select("id, committee_id").eq("email", "kwame.boateng@demo.scos.app").single();
  home = data!.committee_id;
  kwame = data!.id;
});
test.afterAll(async () => {
  if (!admin) return;
  for (const table of ["meetings", "events", "activities"]) await admin.from(table).delete().like("title", `${mark}%`);
});

test("a refused meeting keeps its words, and two presses schedule one", async ({ browser }) => {
  const page = await persona(browser);
  await page.goto("/meetings/new");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Title").fill(`${mark} meeting`);
  await page.locator("[name=startsAt]").fill(local(20, "18:00"));
  await page.locator("[name=endsAt]").fill(local(20, "17:00"));
  await page.locator("[name=location]").fill("Student hall");
  const go = page.getByRole("button", { name: "Schedule and invite" });
  await go.click();
  await expect(page.getByText("It has to end after it starts.")).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue(`${mark} meeting`);
  await expect(page.locator("[name=location]")).toHaveValue("Student hall");
  await page.locator("[name=endsAt]").fill(local(20, "19:00"));
  await go.evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await page.waitForURL(/\/meetings\/[0-9a-f-]{36}/, { timeout: 30_000 });
  const { data } = await admin.from("meetings").select("id").eq("title", `${mark} meeting`);
  expect(data).toHaveLength(1);
});

test("the second person to save minutes is told, and nothing is written over", async ({ browser }) => {
  const id = crypto.randomUUID();
  await admin.from("meetings").insert({ id, committee_id: home, title: `${mark} minutes`, status: "completed", scheduled_at: new Date(Date.now() - 3 * 86_400_000).toISOString(), visibility: "committee", created_by: kwame, chair_id: kwame });
  const one = await persona(browser);
  const two = await persona(browser);
  for (const p of [one, two]) {
    await p.goto(`/admin/meetings/${id}/minutes`);
    await p.waitForLoadState("networkidle");
  }
  await one.locator("[name=closingNotes]").fill("The first version");
  await one.getByRole("button", { name: "Save draft" }).click();
  await expect(one.getByText("Draft saved.")).toBeVisible({ timeout: 20_000 });
  await two.locator("[name=closingNotes]").fill("The second version");
  await two.getByRole("button", { name: "Save draft" }).click();
  await expect(two.getByText("Someone else saved these minutes")).toBeVisible({ timeout: 20_000 });
  await expect(two.locator("[name=closingNotes]")).toHaveValue("The second version");
  // The first person can carry on.
  await one.locator("[name=closingNotes]").fill("The first version, again");
  await one.getByRole("button", { name: "Save draft" }).click();
  await expect
    .poll(async () => (await admin.from("meeting_minutes").select("structured_minutes").eq("meeting_id", id).single()).data?.structured_minutes?.closing_notes, { timeout: 20_000 })
    .toBe("The first version, again");
});

test("an event published on saving is public, at the time that was typed", async ({ browser }) => {
  const page = await persona(browser);
  await page.goto("/admin/events");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("What is it called?").fill(`${mark} event`);
  await page.getByLabel("What will happen").fill("An afternoon for new students.");
  await page.getByLabel("Starts").fill(local(15, "16:00"));
  await page.getByLabel("Ends").fill(local(15, "15:00"));
  await page.getByLabel("Time zone").fill("Africa/Lagos");
  await page.getByRole("button", { name: "Save event" }).click();
  await expect(page.getByText("It has to end after it starts.")).toBeVisible();
  await page.getByLabel("Ends").fill(local(15, "18:00"));
  await page.getByRole("button", { name: "Save event" }).click();
  await expect(page.getByText("Event published. Members have been told.")).toBeVisible({ timeout: 20_000 });
  const { data } = await admin.from("events").select("published, starts_at").eq("title", `${mark} event`).single();
  expect(data!.published).toBe(true);
  expect(new Date(data!.starts_at).toISOString().slice(11, 16)).toBe("15:00");
  await page.getByRole("button", { name: `Cancel ${mark} event` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Keep it" }).click();
  expect((await admin.from("events").select("published").eq("title", `${mark} event`).single()).data!.published).toBe(true);
});

test("a log marked as sent by mistake is put back days later, from its details", async ({ browser }) => {
  const id = crypto.randomUUID();
  await admin.from("activities").insert({ id, committee_id: home, title: `${mark} log`, date: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), category: "Outreach", description: "Handed out flyers by the gate.", duration_minutes: 60, expected_minutes: 60, location: "Main gate", participation_type: "on_ground", created_by: kwame, status: "pending", lifecycle_status: "logged" });
  await admin.from("activity_participants").insert({ activity_id: id, member_id: kwame, submitted_minutes: 60, claimed_minutes: 60, approved_minutes: 0 });
  const sent = await admin.from("activities").update({ lifecycle_status: "submitted_to_iou", sent_without_evidence_reason: "No photos allowed" }).eq("id", id);
  expect(sent.error).toBeNull();
  const page = await persona(browser);
  await page.goto("/admin/activities?show=sent");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `Open ${mark} log` }).click();
  const details = page.getByRole("dialog");
  await expect(details.getByText("Handed out flyers by the gate.")).toBeVisible();
  await expect(details.getByText("No evidence has been added.")).toBeVisible();
  await details.getByRole("button", { name: "Not sent to IOU after all" }).click();
  await expect.poll(async () => (await admin.from("activities").select("lifecycle_status").eq("id", id).single()).data?.lifecycle_status, { timeout: 20_000 }).toBe("logged");
});

test("nobody marks their own hours as reviewed by IOU", async ({ browser }) => {
  const logs = [{ id: crypto.randomUUID(), title: `${mark} own`, who: kwame }, { id: crypto.randomUUID(), title: `${mark} theirs`, who: (await admin.from("profiles").select("id").eq("email", "amina.mensah@demo.scos.app").single()).data!.id as string }];
  const { data: me } = await admin.from("profiles").select("committee_id").eq("id", kwame).single();
  try {
    for (const l of logs) {
      expect((await admin.from("activities").insert({ id: l.id, title: l.title, date: new Date().toISOString().slice(0, 10), category: "Office work", description: "A made-up log.", duration_minutes: 60, location: "Hall", participation_type: "on_ground", committee_id: me!.committee_id, created_by: l.who })).error).toBeNull();
      await admin.from("activity_participants").insert({ activity_id: l.id, member_id: l.who, submitted_minutes: 60, claimed_minutes: 60, approved_minutes: 0 });
      expect((await admin.from("activities").update({ lifecycle_status: "submitted_to_iou", sent_without_evidence_reason: "No photos allowed" }).eq("id", l.id)).error).toBeNull();
    }
    const page = await persona(browser);
    await page.goto("/admin/activities?show=sent");
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Your secretary marks your own logs as reviewed.")).toBeVisible();
    const row = (title: string) => page.getByRole("listitem").filter({ hasText: title });
    await expect(row(logs[0].title).getByText("Yours").first()).toBeAttached();
    await expect(row(logs[0].title).getByRole("checkbox")).toHaveCount(0); // hidden and switched off
    await row(logs[1].title).getByRole("checkbox").check();
    await page.getByRole("button", { name: "Mark 1 as reviewed by IOU" }).click();
    await expect(page.getByRole("status").filter({ hasText: "1 log marked as reviewed by IOU" })).toBeVisible({ timeout: 20_000 });
    const { data: after } = await admin.from("activities").select("id, lifecycle_status").in("id", logs.map((l) => l.id));
    expect(Object.fromEntries(after!.map((a) => [a.id, a.lifecycle_status]))).toEqual({ [logs[0].id]: "submitted_to_iou", [logs[1].id]: "iou_reviewed" });
  } finally {
    await admin.from("activities").delete().in("id", logs.map((l) => l.id));
  }
});
