import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Every amount is in US dollars. Local stack only; it removes what it makes.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.setTimeout(120_000);

const stamp = Date.now();
let admin: SupabaseClient;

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
  await admin.from("finance_entries").delete().like("note", `%${stamp}%`);
  await admin.from("officer_requests").delete().like("title", `%${stamp}%`);
});

test("the treasurer records an expense in dollars", async ({ browser }) => {
  const page = await persona(browser, "Fatima");
  await page.goto("/finance");
  await expect(page.getByLabel("Currency")).toHaveCount(0);
  await page.getByLabel("Amount, USD").fill("12.50");
  await page.getByLabel("What was it?").fill(`Flyers ${stamp}`);
  await page.getByLabel("For which project").fill("Open day");
  await page.getByRole("button", { name: "Add to the ledger" }).click();
  const row = page.getByRole("listitem").filter({ hasText: `Flyers ${stamp}` });
  await expect(row).toContainText("12.50");
  await expect(row).toContainText("USD");
  await expect(page.getByRole("main")).not.toContainText("GHS");
});

test("a chair asks for funds in dollars and the officer sees it", async ({ browser }) => {
  const chair = await persona(browser, "Kwame");
  await chair.goto("/requests");
  await chair.getByRole("radio", { name: /fund/i }).check({ force: true });
  await chair.getByLabel("In a few words").fill(`Hall hire ${stamp}`);
  await chair.getByLabel("How much, USD").fill("90");
  await chair.getByLabel("Details").fill("One hall for four hours, for the open day.");
  await chair.getByRole("button", { name: "Send to the SC Officers" }).click();
  await expect(chair.getByText(`Hall hire ${stamp}`)).toBeVisible();
  const { data } = await admin.from("officer_requests").select("amount, currency").eq("title", `Hall hire ${stamp}`).single();
  expect(data).toMatchObject({ amount: 90, currency: "USD" });
  const officer = await persona(browser, "Sister Noor");
  await officer.goto("/officer/requests");
  await expect(officer.getByText("USD 90", { exact: true })).toBeVisible();
});
