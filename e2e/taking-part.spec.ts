import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Who is falling away, seen by the member, their chair and an SC Officer. Local stack only; it removes what it makes.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.setTimeout(120_000);

let admin: SupabaseClient;
let slipping = "";
const secret = `Private ${Date.now()}`;

async function persona(browser: Browser, name: string, phone = false): Promise<Page> {
  const page = await (await browser.newContext(phone ? { viewport: { width: 390, height: 844 } } : {})).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}
const noSideways = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: home } = await admin.from("committees").select("id").like("slug", "accra%").single();
  const { data } = await admin.rpc("member_standing", { p_committee: home!.id });
  slipping = (data as { full_name: string; status: string }[]).find((p) => p.status === "slipping")!.full_name;
});
test.afterAll(async () => {
  const { data: people } = await admin.from("profiles").select("id").in("full_name", [slipping, "Amina Mensah"]);
  const ids = (people ?? []).map((p) => p.id);
  await admin.from("member_away").delete().in("profile_id", ids);
  await admin.from("member_contacts").delete().in("profile_id", ids);
});

test("a chair sees who and why, notes a call, and an officer sees the call but not the note", async ({ browser }) => {
  const chair = await persona(browser, "Kwame");
  await expect(chair.getByText(/worth a call/).first()).toBeVisible();
  await chair.goto("/admin/taking-part");
  const row = chair.getByRole("list", { name: "Worth a call" }).getByRole("listitem").filter({ hasText: slipping });
  await expect(row).toContainText(/Missed the last \d meetings|Came to \d of \d/);
  await row.getByText("I've been in touch").click();
  await row.getByLabel(/What did they say/).fill(secret);
  await row.getByRole("button", { name: "Save" }).first().click();
  await expect(row.getByText(new RegExp(`Kwame Boateng got in touch.*${secret}`))).toBeVisible({ timeout: 20_000 });
  await expect(row).toContainText("Slipping, contacted");

  const officer = await persona(browser, "Sister Noor");
  await officer.goto("/officer/committees?c=accra-sc");
  const seen = officer.getByRole("list", { name: "Members falling away" }).getByRole("listitem").filter({ hasText: slipping });
  await expect(seen).toContainText("Kwame Boateng got in touch");
  await expect(officer.getByText(secret)).toHaveCount(0);
  await expect(officer.getByText("I've been in touch")).toHaveCount(0);
});

test("a member sees their own standing on a phone, and says when they'll be away", async ({ browser }) => {
  const member = await persona(browser, "Amina", true);
  await member.goto("/taking-part");
  await expect(member.getByRole("heading", { name: "You're taking part" })).toBeVisible();
  expect(await noSideways(member)).toBe(true);
  await member.getByLabel("Away until").fill(new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10));
  await member.getByLabel(/Reason/).fill(secret);
  await member.getByRole("button", { name: "I'll be away" }).click();
  await expect(member.getByRole("heading", { name: /You're away until/ })).toBeVisible({ timeout: 20_000 });

  const chair = await persona(browser, "Kwame", true);
  await chair.goto("/admin/taking-part");
  expect(await noSideways(chair)).toBe(true);
  await expect(chair.getByRole("list", { name: "Away" })).toContainText(secret);

  await member.getByRole("button", { name: "I'm back" }).click();
  await expect(member.getByRole("heading", { name: "You're taking part" })).toBeVisible({ timeout: 20_000 });
});

test("a member can't open the chair's page", async ({ browser }) => {
  const member = await persona(browser, "Amina");
  await member.goto("/admin/taking-part");
  await expect(member.getByRole("list", { name: "Worth a call" })).toHaveCount(0);
});
