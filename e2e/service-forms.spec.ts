import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Attendance fills the logbook, and the logbook fills IOU's supervisor form. Local stack only; it tidies up after itself.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.describe.configure({ mode: "serial" });

const mark = `E2E form ${Date.now()}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
let admin: SupabaseClient;
let ids: Record<"amina" | "kwame" | "noor", string>;
let formId: string;

async function persona(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}
const go = async (page: Page, path: string) => {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
};
const logs = async (title: string) => (await admin.from("activities").select("id, created_by, duration_minutes, lifecycle_status, source_type").eq("title", title)).data ?? [];
async function grade(page: Page) {
  for (const [group, value] of [["Relation with others", "Excellent"], ["Ability to learn", "Very good"], ["Quality of work", "Good"]] as const)
    await page.getByRole("group", { name: group }).getByText(value, { exact: true }).click();
  await page.getByLabel(/I, hereby, affirm/).check();
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data } = await admin.from("profiles").select("id, email").in("email", ["amina.mensah@demo.scos.app", "kwame.boateng@demo.scos.app", "sister.noor@demo.scos.app"]);
  const of = (e: string) => data!.find((p) => p.email.startsWith(e))!.id as string;
  ids = { amina: of("amina"), kwame: of("kwame"), noor: of("sister") };
});
test.afterAll(async () => {
  await admin.from("service_forms").delete().or(`job_description.like.%${mark}%,organisation.like.%${mark}%`);
  await admin.from("activities").delete().like("title", `${mark}%`);
  await admin.from("events").delete().like("title", `${mark}%`);
});

test("one log and one photo cover everyone who was there", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  await go(page, "/activities/new");
  await page.getByLabel("In a few words").fill(`${mark} booth`);
  await page.getByLabel("Where").fill("Accra");
  await page.getByLabel("What happened").fill("Ran the welcome booth together.");
  await page.locator("#file").setInputFiles({ name: "booth.png", mimeType: "image/png", buffer: PNG });
  await page.getByLabel("Other members too").check();
  await page.getByRole("checkbox", { name: "Kwame Boateng" }).check();
  await page.getByRole("button", { name: "Save to my logbook" }).click();
  await page.waitForURL(/\/activities\?message=/, { timeout: 30_000 });
  await expect(page.getByText(/1 other logbook too/)).toBeVisible();
  const made = await logs(`${mark} booth`);
  expect(made.map((l) => l.created_by).sort()).toEqual([ids.amina, ids.kwame].sort());
  const other = await persona(browser, "Kwame");
  await go(other, "/activities");
  const row = other.getByRole("listitem").filter({ hasText: `${mark} booth` });
  await expect(row).toBeVisible();
  await expect(row.getByText("No evidence yet")).toHaveCount(0);
  await other.context().close();
  await page.context().close();
});

test("ticking who came to an event gives them their hours, and unticking takes them back", async ({ browser }) => {
  const { data: me } = await admin.from("profiles").select("committee_id").eq("id", ids.kwame).single();
  const start = new Date(Date.now() - 26 * 3_600_000);
  await admin.from("events").insert({ committee_id: me!.committee_id, title: `${mark} fair`, summary: "A made-up fair.", event_type: "outreach", status: "completed", starts_at: start.toISOString(), ends_at: new Date(+start + 7_200_000).toISOString(), timezone: "Africa/Accra", location: "Accra", published: true, created_by: ids.kwame }).throwOnError();
  const page = await persona(browser, "Kwame");
  await go(page, "/admin/events");
  const names = page.getByRole("group", { name: `Who came to ${mark} fair` });
  if (!(await names.isVisible())) await page.getByRole("listitem").filter({ hasText: `${mark} fair` }).locator("summary").click();
  const form = page.locator("form").filter({ has: names });
  await form.getByRole("combobox").first().selectOption("Other on-ground event");
  await form.getByLabel("Hours each").fill("3");
  await names.getByRole("checkbox", { name: "Amina Mensah" }).check();
  await form.getByRole("button", { name: "Save who came" }).click();
  await expect.poll(() => logs(`${mark} fair`), { timeout: 20_000 }).toMatchObject([{ created_by: ids.amina, source_type: "event" }]);
  await go(page, "/admin/events");
  if (!(await names.isVisible())) await page.getByRole("listitem").filter({ hasText: `${mark} fair` }).locator("summary").click();
  await names.getByRole("checkbox", { name: "Amina Mensah" }).uncheck();
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => logs(`${mark} fair`), { timeout: 20_000 }).toEqual([]);
  await page.context().close();
});

test("a member sends a form and cannot open the officer's desk", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  await go(page, "/service-forms/new");
  await page.getByRole("button", { name: /^(Untick all|Tick all)$/ }).click();
  if (await page.getByRole("button", { name: "Untick all" }).isVisible()) await page.getByRole("button", { name: "Untick all" }).click();
  await page.getByRole("checkbox", { name: new RegExp(`${mark} booth`) }).check();
  await page.getByLabel("Student's job description").fill(`${mark}: ran the welcome booth for new students.`);
  await page.getByLabel("Your IOU student ID").fill("DEMO12345");
  await page.getByRole("button", { name: "Send to the SC Officer" }).click();
  await page.waitForURL(/\/service-forms\/[0-9a-f-]{36}\?message=/, { timeout: 30_000 });
  formId = new URL(page.url()).pathname.split("/").at(-1)!;
  await expect(page.getByText("Waiting for signature")).toBeVisible();
  await page.goto(`/officer/forms/${formId}`);
  await expect(page).toHaveURL(/\/dashboard/);
  expect((await page.request.get(`/api/service-forms/${formId}`)).status()).toBe(404);
  await page.context().close();
});

test("the officer checks, grades and signs with a saved signature", async ({ browser }) => {
  const page = await persona(browser, "Sister Noor");
  await go(page, `/officer/forms/${formId}`);
  await expect(page.getByRole("link", { name: /See the photo|Open the file/ }).first()).toBeVisible();
  await expect(page.getByAltText("Your saved signature")).toBeVisible();
  await grade(page);
  await page.getByRole("button", { name: "Sign the form" }).click();
  await page.waitForURL(/\/officer\/forms.*message=Signed/, { timeout: 30_000 });
  const { data } = await admin.from("service_forms").select("status, supervisor_name, code").eq("id", formId).single();
  expect(data).toMatchObject({ status: "signed", supervisor_name: "Sister Noor" });
  await page.context().close();
});

test("the student uploads it, the chair confirms, and only then do the hours count", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  await go(page, `/service-forms/${formId}`);
  const pdf = await page.request.get(`/api/service-forms/${formId}`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.getByRole("button", { name: "I've uploaded it to IOU" }).click();
  await page.getByRole("button", { name: "IOU approved it", exact: true }).click();
  await expect(page.getByText("Approval to confirm")).toBeVisible({ timeout: 20_000 });
  const mine = async () => (await logs(`${mark} booth`)).find((l) => l.created_by === ids.amina)!.lifecycle_status;
  expect(await mine()).toBe("submitted_to_iou");

  const chair = await persona(browser, "Kwame");
  await go(chair, "/admin/service-forms");
  await chair.getByRole("button", { name: "Confirm IOU approved Amina Mensah's form" }).first().click();
  await expect.poll(mine, { timeout: 20_000 }).toBe("iou_reviewed");

  const { data } = await admin.from("service_forms").select("code").eq("id", formId).single();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/verify/${data!.code}`);
  await expect(visitor.getByRole("heading", { name: "This form was signed in SCOS" })).toBeVisible();
  await expect(visitor.getByText("DEMO12345")).toHaveCount(0);
  for (const p of [page, chair, visitor]) await p.context().close();
});

test("an outside supervisor signs once by private link, with no account", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  await go(page, "/service-forms/new?where=elsewhere");
  await page.getByLabel("Organisation's name").fill(`${mark} orphanage`);
  await page.getByLabel("Total hours worked").fill("12.5");
  await page.getByLabel("Starting date").fill("2026-10-01");
  await page.getByLabel("Ending date").fill("2026-10-20");
  await page.getByLabel("Your job description").fill("Taught reading to eight children every Saturday.");
  await page.getByLabel("Supervisor's name").fill("Mr Mensah");
  await page.getByLabel("Supervisor's email").fill("mensah@example.test");
  await page.getByLabel("Your IOU student ID").fill("DEMO12345");
  await page.getByRole("button", { name: "Email it to my supervisor" }).click();
  await page.waitForURL(/\/service-forms\/[0-9a-f-]{36}\?message=/, { timeout: 30_000 });
  const id = new URL(page.url()).pathname.split("/").at(-1)!;
  // The student is never shown a link they could sign with.
  expect(await page.content()).not.toContain("/sign/");

  // Only its hash is kept, so the test puts in one it knows.
  const key = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(key).digest("hex");
  await admin.from("service_forms").update({ link_hash: hash }).eq("id", id).throwOnError();
  const boss = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await go(boss, `/sign/${key}`);
  await expect(boss.getByRole("heading", { level: 1 })).toHaveText("Sign for Amina Mensah");
  await expect(boss.getByText("DEMO12345")).toHaveCount(0);
  await grade(boss);
  await expect(boss.getByRole("button", { name: "Sign the form" })).toBeDisabled();
  const pad = boss.getByRole("img", { name: "Signature box, empty" });
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await boss.mouse.move(box.x + 40, box.y + 60);
  await boss.mouse.down();
  await boss.mouse.move(box.x + 120, box.y + 25, { steps: 8 });
  await boss.mouse.move(box.x + 200, box.y + 70, { steps: 8 });
  await boss.mouse.up();
  await boss.getByRole("button", { name: "Sign the form" }).click();
  await expect(boss.getByRole("heading", { name: "Signed. Thank you" })).toBeVisible({ timeout: 30_000 });
  await go(boss, `/sign/${key}`);
  await expect(boss.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();
  expect((await page.request.get(`/api/service-forms/${id}`)).status()).toBe(200);
  for (const p of [page, boss]) await p.context().close();
});
