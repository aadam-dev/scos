import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";

// The audit screens by role: what is recorded, who may read it, and that it
// cannot be changed. Local stack only: it adds a ledger entry.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.describe.configure({ mode: "serial" });

const note = `E2E banner ${Date.now()}`;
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

test("the treasurer sees in the ledger's history what the chair did", async ({ browser }) => {
  const chair = await persona(browser, "Kwame Boateng");
  await chair.goto("/finance");
  await chair.waitForLoadState("networkidle");
  await chair.getByLabel("Amount").fill("75");
  await chair.getByLabel("What was it?").fill(note);
  await chair.getByLabel("For which project").fill("Open day");
  await chair.getByRole("button", { name: "Add to the ledger" }).click();
  await expect(chair.getByRole("button", { name: `History of ${note}` })).toBeVisible({ timeout: 15_000 });
  await chair.context().close();

  const treasurer = await persona(browser, "Fatima Diallo");
  await treasurer.goto("/finance");
  await treasurer.waitForLoadState("networkidle");
  await treasurer.getByRole("button", { name: `History of ${note}` }).click();
  const panel = treasurer.getByRole("dialog");
  await expect(panel.getByText("Kwame Boateng")).toBeVisible();
  await expect(panel.getByText("added to the ledger")).toBeVisible();
  await treasurer.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await treasurer.context().close();
});

test("a member reads the history of their own log and nobody else's", async ({ browser }) => {
  const member = await persona(browser, "Amina Mensah");
  await member.goto("/activities");
  await member.waitForLoadState("networkidle");
  await member.getByRole("button", { name: /^History of / }).last().click();
  const panel = member.getByRole("dialog");
  await expect(panel.getByText("logged it")).toBeVisible();
  await expect(panel.getByText("marked as sent to IOU")).toBeVisible();
  await expect(panel.getByText("Kwame Boateng").first()).toBeVisible();

  const { data: me } = await admin.from("profiles").select("id").eq("full_name", "Amina Mensah").single();
  const { data: other } = await admin.from("audit_log").select("entity_id").eq("entity_type", "activities").neq("subject_id", me!.id).neq("actor_id", me!.id).limit(1).single();
  const res = await member.request.get(`/api/history/${other!.entity_id}`);
  expect(res.status()).toBe(200);
  expect((await res.json()).lines).toEqual([]);

  await member.goto("/officer/audit");
  await expect(member).toHaveURL(/\/dashboard/);
  expect((await member.request.get("/api/exports/audit")).status()).toBe(403);
  await member.context().close();
});

test("an officer finds an entry across committees, exports it, and the export is recorded", async ({ browser }) => {
  const officer = await persona(browser, "Sister Noor");
  await officer.goto("/officer/audit");
  await expect(officer.getByRole("heading", { name: "Audit trail", level: 1 })).toBeVisible();
  await officer.getByLabel("Person").fill("Kwame");
  await officer.getByLabel("What", { exact: true }).selectOption("money");
  await officer.getByRole("button", { name: "Show", exact: true }).click();
  await expect(officer).toHaveURL(/who=Kwame/);
  await expect(officer.getByText(note)).toBeVisible();

  const href = await officer.getByRole("link", { name: "Export to Excel" }).getAttribute("href");
  const res = await officer.request.get(href!);
  expect(res.status()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await res.body()) as unknown as ArrayBuffer);
  const rows = wb.getWorksheet("Audit trail")!.getSheetValues().map((r) => JSON.stringify(r));
  expect(rows.some((r) => r?.includes(note) && r.includes("Kwame Boateng"))).toBe(true);

  await officer.goto("/officer/audit?area=audit");
  await expect(officer.getByText("exported the audit trail").first()).toBeVisible();
  await officer.context().close();
});

test("a chair sees their own committee only", async ({ browser }) => {
  const chair = await persona(browser, "Kwame Boateng");
  await chair.goto("/admin/committee");
  await chair.getByRole("link", { name: "Audit trail" }).click();
  await expect(chair.getByRole("heading", { name: "Audit trail", level: 1 })).toBeVisible();
  await expect(chair.getByLabel("Committee", { exact: true })).toHaveCount(0);
  const { data: elsewhere } = await admin.from("committees").select("id").eq("name", "Lagos Student Committee").single();
  await chair.goto(`/officer/audit?committee=${elsewhere!.id}`);
  await expect(chair.getByText("Nothing matches")).toBeVisible();
  await chair.context().close();
});

test("a meeting's page tells its whole story", async ({ browser }) => {
  // One of the demo's own meetings (ids start d3e0): the trail also remembers meetings since deleted.
  const { data: minutes } = await admin.from("meeting_minutes").select("meeting_id").eq("status", "published").gte("meeting_id", "d3e00000-0000-0000-0000-000000000000").lt("meeting_id", "d3e10000-0000-0000-0000-000000000000").limit(1).single();
  const officer = await persona(browser, "Sister Noor");
  await officer.goto(`/meetings/${minutes!.meeting_id}`);
  const history = officer.locator("section#history");
  await expect(history.getByText("signed off and published the minutes")).toBeVisible();
  await expect(history.getByText("scheduled a meeting")).toBeVisible();
  await expect(history.getByText(/Invited \d+ people/)).toBeVisible();
  await officer.context().close();
});
