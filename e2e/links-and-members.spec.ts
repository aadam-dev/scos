import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// QR codes and the member list. Local stack only; it removes what it makes.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.setTimeout(120_000);

const stamp = Date.now();
const email = `e2e.place.${stamp}@example.org`;
const name = `Place ${stamp}`;
let admin: SupabaseClient;
let user = "";

async function persona(browser: Browser, who: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${who}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

test.beforeAll(() => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
});
test.afterAll(async () => {
  await admin.from("saved_links").delete().like("title", `%${stamp}%`);
  await admin.from("committee_roster").delete().like("full_name", `%${stamp}%`);
  if (user) await admin.auth.admin.deleteUser(user);
});

test("a member makes a QR code and keeps the link", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  await page.goto("/qr");
  await page.getByLabel("Link", { exact: true }).fill("not a link");
  await expect(page.getByText("doesn't look like a full")).toBeVisible();
  await page.getByLabel("Link", { exact: true }).fill(`https://example.org/r/${stamp}`);
  await page.getByLabel("Words under the code (optional)").fill("Study with IOU");
  await expect(page.getByRole("img", { name: `QR code for https://example.org/r/${stamp}` })).toBeVisible();

  const [png] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Picture (PNG)" }).click()]);
  expect(png.suggestedFilename()).toBe("qr-study-with-iou.png");
  expect(readFileSync(await png.path()).subarray(1, 4).toString()).toBe("PNG");
  const [svg] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "For print (SVG)" }).click()]);
  expect(readFileSync(await svg.path(), "utf8")).toContain("Study with IOU");

  await page.getByLabel("Save this link as").fill(`Mine ${stamp}`);
  await page.getByRole("button", { name: "Save link" }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^Mine ${stamp}`) })).toBeVisible();

  // Someone's own link is theirs alone, even for the chair.
  const chair = await persona(browser, "Kwame");
  await chair.goto("/qr");
  await expect(chair.getByRole("button", { name: /^Accra referral link/ })).toBeVisible();
  await expect(chair.getByText(`Mine ${stamp}`)).toHaveCount(0);
});

test("a chair lists someone by name, adds the email later, and they join", async ({ browser }) => {
  const made = await admin.auth.admin.createUser({ email, email_confirm: true, password: `T-${crypto.randomUUID()}` });
  user = made.data.user?.id ?? "";
  const state = async () => (await admin.from("profiles").select("membership_status, position").eq("id", user).single()).data;
  expect(await state()).toMatchObject({ membership_status: "pending_review" });

  const page = await persona(browser, "Kwame");
  await page.goto("/admin/members");
  const add = page.locator("#invite");
  await add.getByLabel("Name").fill(name);
  await add.getByLabel("Position").selectOption("assistant_treasurer");
  await add.getByRole("button", { name: "Add to the list" }).click();
  const row = page.locator("#roster li").filter({ hasText: name });
  await expect(row).toContainText("Needs an email");
  await expect(row).toContainText("Assistant treasurer");

  await row.locator("summary").click();
  await row.getByLabel("Google email (optional)").fill(email);
  await row.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect(page.locator("#members")).toContainText(name);
  expect(await state()).toMatchObject({ membership_status: "active", position: "assistant_treasurer" });
});

test("the site says who built SCOS and does not pose as IOU", async ({ page }) => {
  for (const path of ["/", "/login", "/about"]) {
    await page.goto(path);
    await expect(page.locator('img[src*="iou-logo"]')).toHaveCount(0);
  }
  await page.goto("/");
  await expect(page.getByRole("banner")).toContainText("for IOU Student Committees");
  await expect(page.getByRole("contentinfo")).toContainText("Not yet an official IOU service");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "aadambuilds.dev" })).toHaveAttribute("href", "https://aadambuilds.dev");
});
