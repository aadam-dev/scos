import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";

// Visits and the people met: the sheet, the follow-up, and who may see whom.
// Local stack only: it adds people and removes them again.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.describe.configure({ mode: "serial" });

const stamp = Date.now();
const visit = `E2E visit ${stamp}`;
const first = `E2E Ama ${stamp}`;
const second = `E2E Kofi ${stamp}`;
let admin: SupabaseClient;

async function persona(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

test.beforeAll(() => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
});
test.afterAll(async () => {
  const { data } = await admin.from("outreach_visits").select("id").eq("title", visit);
  for (const v of data ?? []) {
    await admin.from("outreach_contacts").delete().eq("visit_id", v.id);
    await admin.from("outreach_visits").delete().eq("id", v.id);
  }
});

test("a member records a visit, pastes people into the sheet and follows one up", async ({ browser }) => {
  const member = await persona(browser, "Amina Mensah");
  await member.goto("/visits");
  await member.waitForLoadState("networkidle");
  await member.getByLabel("What was it?").fill(visit);
  await member.getByRole("button", { name: "Save and add people" }).click();
  await expect(member.getByRole("heading", { level: 1, name: visit })).toBeVisible({ timeout: 15_000 });

  await member.getByLabel("Name, person 1").evaluate((el, text) => {
    const data = new DataTransfer();
    data.setData("text", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, `${first}\t+233 20 000 0001\t\tPsychology\n${second}\t\tnot-an-email\tVolunteering`);
  await expect(member.getByLabel("Name, person 2")).toHaveValue(second);

  // Nobody is saved without their agreement.
  await member.getByRole("button", { name: "Save 2 people" }).click();
  expect((await admin.from("outreach_contacts").select("id").eq("full_name", first)).data).toEqual([]);
  await member.getByLabel(/Everyone here agreed/).check();
  await member.getByLabel("Email, person 2").fill(`kofi${stamp}@example.org`);
  await member.getByRole("button", { name: "Save 2 people" }).click();
  await expect(member.getByText("2 people saved.")).toBeVisible({ timeout: 15_000 });

  await member.getByRole("link", { name: new RegExp(first) }).first().click();
  await expect(member.getByRole("heading", { level: 1, name: first })).toBeVisible({ timeout: 15_000 });
  await expect(member.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/233200000001");
  await member.waitForLoadState("networkidle");
  await member.getByLabel("How did it go?").selectOption("interested");
  await member.getByLabel("What was said?").fill("Will visit the open day.");
  await member.getByRole("button", { name: "Save follow-up" }).click();
  await expect(member.getByText(/Will visit the open day/).first()).toBeVisible({ timeout: 15_000 });
  await member.context().close();
});

test("the treasurer sees the visit but none of the people, on screen or from the database", async ({ browser }) => {
  const page = await persona(browser, "Fatima Diallo");
  const { data } = await admin.from("outreach_visits").select("id").eq("title", visit).single();
  const { data: ama } = await admin.from("outreach_contacts").select("id").eq("full_name", first).single();
  await page.goto(`/visits/${data!.id}`);
  await expect(page.getByText("2 people in all")).toBeVisible();
  await expect(page.getByText(first)).toHaveCount(0);
  await page.goto(`/visits/people/${ama!.id}`);
  await expect(page.getByRole("heading", { level: 1, name: first })).toHaveCount(0);
  expect((await page.request.get("/api/exports/outreach")).status()).toBe(403);
  await page.context().close();
});

test("the chair exports the list and can forget someone, leaving no name on the audit trail", async ({ browser }) => {
  const chair = await persona(browser, "Kwame Boateng");
  const file = await chair.request.get("/api/exports/outreach");
  expect(file.status()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await file.body()) as unknown as ArrayBuffer);
  const names = wb.worksheets[0]!.getColumn(1).values.map(String);
  expect(names).toEqual(expect.arrayContaining([first, second]));

  const { data: ama } = await admin.from("outreach_contacts").select("id").eq("full_name", first).single();
  await chair.goto(`/visits/people/${ama!.id}`);
  await chair.waitForLoadState("networkidle");
  await chair.getByText("Remove this person").click();
  await chair.getByRole("button", { name: "Remove for good" }).click();
  await expect(chair.getByRole("heading", { level: 1, name: visit })).toBeVisible({ timeout: 15_000 });
  expect((await admin.from("outreach_contacts").select("id").eq("id", ama!.id)).data).toEqual([]);
  const { data: trail } = await admin.from("audit_log").select("action, meta").eq("entity_id", ama!.id);
  expect(trail!.map((t) => t.action)).toEqual(expect.arrayContaining(["create", "update", "delete"]));
  expect(JSON.stringify(trail)).not.toContain("Ama");
  expect(JSON.stringify(trail)).not.toContain("233");
  await chair.context().close();
});

test("a visitor with only the public key can change and read nothing", async () => {
  const visitor = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  for (const table of ["public_committees", "committees", "profiles", "outreach_contacts", "outreach_visits"]) {
    const { error } = await visitor.from(table).update({ name: "taken over" }).neq("id", "00000000-0000-0000-0000-000000000000");
    expect(error, `${table} update`).not.toBeNull();
    expect((await visitor.from(table).delete().neq("id", "00000000-0000-0000-0000-000000000000")).error, `${table} delete`).not.toBeNull();
  }
  expect((await visitor.from("outreach_contacts").select("full_name")).data ?? []).toEqual([]);
  expect((await visitor.from("public_committees").select("*").limit(1)).data).toHaveLength(1);
});
