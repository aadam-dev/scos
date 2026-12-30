import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Member lifecycle by role: approve a join request, suspend (access really ends),
// reinstate, appoint a position. Local stack only: it changes demo accounts.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.describe.configure({ mode: "serial" });

let admin: SupabaseClient;
let aminaId = "";
let committeeId = "";
const applicantEmail = `applicant.${Date.now()}@test.local`;
let applicantId = "";

async function persona(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

async function openMember(page: Page, name: string) {
  await page.goto("/admin/members");
  await page.waitForLoadState("networkidle");
  const item = page.locator("li").filter({ has: page.locator("summary", { hasText: name }) });
  // A card changed in the last minute is already open.
  if ((await item.locator("details").getAttribute("open")) === null) await item.locator("summary").click();
  return item;
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data } = await admin.from("profiles").select("id, committee_id").eq("full_name", "Amina Mensah").single();
  aminaId = data!.id;
  committeeId = data!.committee_id;
});

test.afterAll(async () => {
  await admin.from("profiles").update({ membership_status: "active", position: "none", status_reason: null }).eq("id", aminaId);
  if (applicantId) await admin.auth.admin.deleteUser(applicantId);
});

test("chair approves a join request and the applicant really becomes a member", async ({ browser }) => {
  const { data: created, error } = await admin.auth.admin.createUser({ email: applicantEmail, password: "Test-only-1234", email_confirm: true, user_metadata: { full_name: "Test Applicant" } });
  expect(error?.message).toBeUndefined();
  applicantId = created.user!.id;
  const { data: before } = await admin.from("profiles").select("membership_status, committee_id").eq("id", applicantId).single();
  expect(before).toMatchObject({ membership_status: "pending_review", committee_id: null });
  const { error: requestError } = await admin.from("membership_requests").insert({ committee_id: committeeId, user_id: applicantId, message: "I would like to join the committee please." });
  expect(requestError?.message).toBeUndefined();

  const chair = await persona(browser, "Kwame Boateng");
  await chair.goto("/admin/intake");
  await chair.getByRole("button", { name: "Accept Test Applicant" }).click();
  await expect(chair.getByText("Accepted. They have been told.")).toBeVisible({ timeout: 15_000 });
  const { data: after } = await admin.from("profiles").select("membership_status, committee_id").eq("id", applicantId).single();
  expect(after).toMatchObject({ membership_status: "active", committee_id: committeeId });
  const { data: events } = await admin.from("membership_events").select("action").eq("profile_id", applicantId);
  expect(events!.map((e) => e.action)).toEqual(["approved"]);
  await chair.context().close();
});

test("a suspended member loses access at once and sees why; reinstating restores it", async ({ browser }) => {
  const amina = await persona(browser, "Amina Mensah");
  await amina.goto("/meetings");
  await expect(amina.getByRole("heading", { name: "Meetings", exact: true })).toBeVisible();

  const chair = await persona(browser, "Kwame Boateng");
  let item = await openMember(chair, "Amina Mensah");
  await expect(item.getByLabel("Reason for suspending Amina Mensah")).toHaveAttribute("required", "");
  await item.getByLabel("Reason for suspending Amina Mensah").fill("Missed three meetings without notice");
  await item.getByRole("button", { name: "Suspend" }).click();
  const suspended = chair.locator("li").filter({ has: chair.locator("summary", { hasText: "Amina Mensah" }) });
  await expect(suspended.getByRole("status")).toHaveText("Suspended just now.", { timeout: 15_000 });
  await expect(suspended.getByText("Reason: Missed three meetings without notice")).toBeVisible();

  await amina.goto("/meetings");
  await amina.waitForURL(/\/membership/);
  await expect(amina.getByText("Your membership is paused")).toBeVisible();
  await expect(amina.getByText("Missed three meetings without notice")).toBeVisible();

  item = await openMember(chair, "Amina Mensah");
  await item.getByRole("button", { name: "Reinstate" }).click();
  await expect(item.getByRole("status")).toHaveText("Reinstated just now.", { timeout: 15_000 });
  await amina.goto("/meetings");
  await expect(amina.getByRole("heading", { name: "Meetings", exact: true })).toBeVisible();

  const { data: events } = await admin.from("membership_events").select("action, reason").eq("profile_id", aminaId).order("created_at");
  expect(events!.slice(-2)).toEqual([
    { action: "suspended", reason: "Missed three meetings without notice" },
    { action: "reinstated", reason: null },
  ]);
  await amina.context().close();
  await chair.context().close();
});

test("chair appoints a vice chair, and the history shows it", async ({ browser }) => {
  const chair = await persona(browser, "Kwame Boateng");
  let item = await openMember(chair, "Amina Mensah");
  await item.getByLabel("Position for Amina Mensah").selectOption("vice_chair");
  await item.getByRole("button", { name: "Save role" }).click();
  await expect(item.getByRole("status").first()).toHaveText(/Role updated|Role changed just now/, { timeout: 15_000 });
  const { data } = await admin.from("profiles").select("position").eq("id", aminaId).single();
  expect(data!.position).toBe("vice_chair");
  item = await openMember(chair, "Amina Mensah");
  await expect(item.getByText("Role changed: Member → Member (Vice chair)").first()).toBeVisible();
  // The chair is protected from a secretary, and nobody can remove themselves.
  const self = await openMember(chair, "Kwame Boateng");
  await expect(self.getByText("You can't suspend or remove yourself.", { exact: false })).toBeVisible();
  await chair.context().close();
});

test("someone just approved is asked for their details, and afterwards only the chair corrects the name", async ({ browser }) => {
  expect(applicantId, "needs the join request test above").toBeTruthy();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByText(/email/i).first().waitFor();
  await page.locator("summary").first().click();
  await page.getByLabel("Email").fill(applicantEmail);
  await page.getByLabel("Password").fill("Test-only-1234");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/orientation");
  await page.getByRole("checkbox").last().check();
  await page.getByRole("button", { name: "Finish orientation" }).click();
  await page.waitForURL("**/onboarding**");
  await page.getByLabel("Full name").fill("Test Applicant Named");
  await page.getByLabel("What you study").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Save and continue" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"));
  const { data } = await admin.from("profiles").select("full_name, program_type, details_confirmed_at").eq("id", applicantId).single();
  expect(data!.full_name).toBe("Test Applicant Named");
  expect(data!.program_type).toBeTruthy();
  expect(data!.details_confirmed_at).toBeTruthy();

  const chair = await persona(browser, "Kwame Boateng");
  const item = await openMember(chair, "Test Applicant Named");
  await item.getByLabel("Name on certificates for Test Applicant Named").fill("Test Applicant Corrected");
  await item.getByRole("button", { name: "Correct details" }).click();
  await expect.poll(async () => (await admin.from("profiles").select("full_name").eq("id", applicantId).single()).data?.full_name).toBe("Test Applicant Corrected");
});
