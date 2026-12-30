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
  // Let the first page finish arriving, or it can replace the page the test opens next.
  await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
  return page;
}

test.beforeAll(() => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
});
test.afterAll(async () => {
  await admin.from("finance_entries").delete().like("note", `%${stamp}%`);
  await admin.from("funding_requests").delete().like("title", `%${stamp}%`);
  await admin.from("finance_entries").delete().like("campaign", `%${stamp}%`);
  await admin.from("officer_requests").delete().like("title", `%${stamp}%`);
});

test("the treasurer records an expense in dollars", async ({ browser }) => {
  const page = await persona(browser, "Fatima");
  const broken: string[] = [];
  page.on("pageerror", (e) => broken.push(e.message));
  await page.goto("/funding/new");
  await page.goto("/finance");
  await expect(page.getByLabel("Amount, USD")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(broken, "the server and the browser draw the same page").toEqual([]);
  await expect(page.getByLabel("Currency")).toHaveValue("USD");
  await page.getByLabel("Amount, USD").fill("12.50");
  await page.getByLabel("What was it?").fill(`Flyers ${stamp}`);
  await page.getByLabel("For which project").fill("Open day");
  await page.getByRole("button", { name: "Add to the ledger" }).click();
  const row = page.getByRole("listitem").filter({ hasText: `Flyers ${stamp}` });
  await expect(row).toContainText("12.50");
  await expect(row).toContainText("USD");
  await expect(row).not.toContainText("GHS");
});

test("the treasurer pays in cedis and SCOS works out the dollars", async ({ browser }) => {
  const page = await persona(browser, "Fatima");
  await page.goto("/finance");
  await page.getByLabel("Currency").selectOption("GHS");
  await expect(page.getByText("Make sure the rate is current")).toBeVisible();
  await page.getByLabel("How many GHS is 1 USD?").fill("12.5");
  await page.getByLabel("Amount, GHS").fill("100");
  await expect(page.getByText("= USD 8.00")).toBeVisible();
  await page.getByLabel("What was it?").fill(`Taxi ${stamp}`);
  await page.getByLabel("For which project").fill("Open day");
  await page.getByRole("button", { name: "Add to the ledger" }).click();
  const row = page.getByRole("listitem").filter({ hasText: `Taxi ${stamp}` });
  await expect(row).toContainText("8.00");
  await expect(row).toContainText("GHS 100.00");
  const { data } = await admin.from("finance_entries").select("amount, currency, local_currency, local_amount, rate").eq("note", `Taxi ${stamp}`).single();
  expect(data).toMatchObject({ amount: 8, currency: "USD", local_currency: "GHS", local_amount: 100, rate: 12.5 });
});

test("a budget goes from the treasurer to the chair, the officer and back", async ({ browser }) => {
  test.setTimeout(240_000);
  const title = `Hall evening ${stamp}`;
  const fatima = await persona(browser, "Fatima");
  await fatima.goto("/funding/new");
  await fatima.getByLabel("Name of the programme").fill(title);
  await fatima.getByLabel("Day", { exact: true }).fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
  await fatima.getByLabel("Place").fill("Town hall");
  await fatima.getByLabel("Who is it for?").fill("Fifty students");
  await fatima.getByLabel("What should it achieve?").fill("Fifty people hear about IOU from a student.");
  await fatima.getByLabel("Prices are in").selectOption("GHS");
  await fatima.getByLabel("How many GHS is 1 USD?").fill("10");
  await fatima.getByLabel("Line 1: item").fill("Hall hire");
  await fatima.getByLabel("Line 1: price each, GHS").fill("500");
  await fatima.getByLabel("Line 2: item").fill("Flyers");
  await fatima.getByLabel("Line 2: how many").fill("200");
  await fatima.getByLabel("Line 2: price each, GHS").fill("2");
  await fatima.getByLabel(/What your committee will pay/).fill("10");
  await expect(fatima.getByText("USD 80.00")).toBeVisible();
  await fatima.getByRole("button", { name: "Save and look it over" }).click();
  await fatima.waitForURL(/\/funding\/[0-9a-f-]{36}$/);
  await expect(fatima.getByRole("button", { name: "Send to the SC Officers" })).toHaveCount(0);
  const id = fatima.url().split("/").at(-1)!;

  const noor = await persona(browser, "Sister Noor");
  await noor.goto(`/officer/funding/${id}`);
  await expect(noor.getByRole("heading", { name: "Page not found" })).toBeVisible();
  expect(await noor.content(), "a draft is the committee's own").not.toContain(title);

  const kwame = await persona(browser, "Kwame");
  await kwame.goto(`/funding/${id}`);
  await kwame.getByRole("button", { name: "Send to the SC Officers" }).click();
  await expect(kwame.getByRole("heading", { name: "With the SC Officers" })).toBeVisible();

  await noor.goto(`/officer/funding/${id}`);
  await noor.getByLabel(/^Hall hire/).fill("40");
  await noor.getByRole("button", { name: "Approve the lower amount" }).click();
  await expect(noor.getByText("Say why it was reduced.")).toBeVisible();
  await expect(noor.getByLabel(/^Hall hire/), "a refused save keeps what was typed").toHaveValue("40");
  await noor.getByLabel("Note to the committee").fill("The hall gives students a lower price.");
  await noor.getByRole("button", { name: "Approve the lower amount" }).click();
  await expect(noor.getByRole("heading", { name: "Approved" })).toBeVisible();

  await fatima.goto(`/funding/${id}`);
  await expect(fatima.getByText("The hall gives students a lower price.")).toBeVisible();
  await fatima.getByRole("button", { name: "Yes, it arrived" }).click();
  await expect(fatima.getByRole("heading", { name: "Spend it, line by line" })).toBeVisible();
  await fatima.getByRole("link", { name: "Add spending" }).click();
  await expect(fatima.getByLabel("Paid from IOU funding?")).not.toHaveValue("");
  await fatima.getByLabel("Amount, USD").fill("38");
  await fatima.getByLabel("What was it?").fill(`Hall ${stamp}`);
  await fatima.getByRole("button", { name: "Add to the ledger" }).click();
  await expect(fatima.getByRole("listitem").filter({ hasText: `Hall ${stamp}` })).toContainText("38.00");

  await admin.from("funding_requests").update({ programme_on: new Date().toISOString().slice(0, 10) }).eq("id", id);
  await fatima.goto(`/funding/${id}`);
  await fatima.getByLabel("What happened?").fill("Fifty-two people came, and nine want to apply.");
  await fatima.getByRole("button", { name: "Send the report" }).click();
  await expect(fatima.getByRole("heading", { name: "Report", exact: true })).toBeVisible();
  await noor.goto(`/officer/funding/${id}`);
  await expect(noor.getByLabel("Sent back to IOU, USD")).toHaveValue("32");
  await noor.getByRole("button", { name: "Accept the report" }).click();
  await expect(noor.getByText("USD 32.00 went back to the fund.")).toBeVisible();

  const amina = await persona(browser, "Amina");
  await amina.goto(`/funding/${id}`);
  await expect(amina, "a member can't open the money").toHaveURL(/dashboard/);
});

test("a student's issue is a conversation with one officer", async ({ browser }) => {
  const title = `Fees page ${stamp}`;
  const amina = await persona(browser, "Amina");
  await amina.goto("/requests");
  await amina.getByRole("radio", { name: "A student's issue" }).check({ force: true });
  await amina.getByLabel("In a few words").fill(title);
  await amina.getByLabel("Details").fill("A student paid and still sees the payment page.");
  await amina.getByLabel(/It is urgent/).check();
  await amina.getByRole("button", { name: "Send to the SC Officers" }).click();
  await amina.getByRole("link", { name: title }).click();
  await expect(amina.getByText("No officer has replied yet")).toBeVisible();
  const url = amina.url();

  const fatima = await persona(browser, "Fatima");
  await fatima.goto(url);
  await expect(fatima.getByRole("heading", { name: "Page not found" })).toBeVisible();
  expect(await fatima.content(), "a treasurer can't read a student's issue").not.toContain(title);

  const noor = await persona(browser, "Sister Noor");
  await noor.goto("/officer/requests");
  await noor.getByRole("link", { name: title }).click();
  await noor.getByRole("button", { name: "I'll take it" }).click();
  await expect(noor.getByRole("region", { name: "Who has it" }).getByText("You", { exact: true })).toBeVisible();
  await noor.getByLabel("Your reply").fill("Which browser do they use?");
  await noor.getByRole("button", { name: "Reply and wait for them" }).click();
  await expect(noor.getByText("Waiting for the committee")).toBeVisible();

  await amina.reload();
  await expect(amina.getByText("Which browser do they use?")).toBeVisible();
  await amina.getByLabel("Your answer").fill("Chrome, on a phone.");
  await amina.getByRole("button", { name: "Send", exact: true }).click();
  await expect(amina.getByText("Being looked at")).toBeVisible();
  await amina.getByRole("button", { name: "It's solved" }).click();
  await expect(amina.getByText("Solved", { exact: true }).first()).toBeVisible();
  const { data } = await admin.from("notifications").select("title, body").like("href", `%${url.split("/").at(-1)}`);
  expect(JSON.stringify(data), "a student's issue is never named in a notification").not.toContain(title);
});

test("a comma is read the way it was meant, and a wrong entry comes out with a reason", async ({ browser }) => {
  const page = await persona(browser, "Fatima");
  await page.goto("/finance");
  await page.waitForLoadState("networkidle");
  const add = async (amount: string, note: string) => {
    await page.getByLabel("Amount, USD").fill(amount);
    await page.getByLabel("Day it was paid").fill(new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10));
    await page.getByLabel("What was it?").fill(note);
    await page.getByLabel("For which project").fill("Open day");
    await page.getByRole("button", { name: "Add to the ledger" }).click();
  };
  await add("12,3456", `Unclear ${stamp}`);
  await expect(page.getByText("Write the amount.")).toBeVisible();
  await expect(page.getByLabel("What was it?")).toHaveValue(`Unclear ${stamp}`);
  await add("45,75", `Comma ${stamp}`);
  const row = page.getByRole("listitem").filter({ hasText: `Comma ${stamp}` });
  await expect(row).toContainText("45.75");
  const { data } = await admin.from("finance_entries").select("id, amount, created_at").eq("note", `Comma ${stamp}`).single();
  expect(data!.amount).toBe(45.75);
  expect(Date.now() - Date.parse(data!.created_at)).toBeGreaterThan(38 * 86_400_000);
  await page.getByRole("button", { name: `Take out Comma ${stamp}` }).click();
  await page.getByLabel("What was wrong with it?").fill("Paid by someone else");
  await page.getByRole("button", { name: "Take it out" }).click();
  await expect(row).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(async () => (await admin.from("audit_log").select("meta").eq("entity_id", data!.id).eq("action", "finance.removed").maybeSingle()).data?.meta, { timeout: 20_000 }).toMatchObject({ reason: "Paid by someone else", amount: 45.75 });
});

test("nobody approves or sends a budget they haven't seen, and short money is counted as what arrived", async ({ browser }) => {
  test.setTimeout(240_000);
  const title = `Stale page ${stamp}`;
  const { data: people } = await admin.from("profiles").select("id, committee_id, full_name, email").in("email", ["fatima.diallo@demo.scos.app", "kwame.boateng@demo.scos.app"]);
  const tre = people!.find((p) => p.email.startsWith("fatima"))!;
  const today = new Date().toISOString().slice(0, 10);
  const id = crypto.randomUUID();
  const line = crypto.randomUUID();
  const made = await admin.from("funding_requests").insert({ id, committee_id: tre.committee_id, author_id: tre.id, author_name: tre.full_name, title, programme_on: today, half_year: `${today.slice(0, 4)}-S${Number(today.slice(5, 7)) <= 6 ? 1 : 2}`, place: "Hall", audience: "Students", goal: "See that nobody is surprised", asked: 100, status: "draft" });
  expect(made.error).toBeNull();
  await admin.from("funding_lines").insert({ id: line, request_id: id, sort: 1, item: "Hall", quantity: 1, unit_cost: 100, usd: 100 });
  /** What another person's save does: new lines, a new version. */
  const change = async (cost: number) => {
    await admin.from("funding_lines").delete().eq("request_id", id);
    await admin.from("funding_lines").insert({ request_id: id, sort: 1, item: "Hall", quantity: 1, unit_cost: cost, usd: cost });
    await admin.from("funding_requests").update({ asked: cost, updated_at: new Date().toISOString() }).eq("id", id);
  };

  const kwame = await persona(browser, "Kwame");
  await kwame.goto(`/funding/${id}`);
  await kwame.waitForLoadState("networkidle");
  await change(120);
  await kwame.getByRole("button", { name: "Send to the SC Officers" }).click();
  await expect(kwame.getByText("This budget has changed since you opened it")).toBeVisible({ timeout: 20_000 });
  await kwame.goto(`/funding/${id}/edit`);
  await kwame.waitForLoadState("networkidle");
  await change(130);
  await kwame.getByLabel("Place").fill("Another hall");
  await kwame.getByRole("button", { name: "Save and look it over" }).click();
  await expect(kwame.getByText("Someone else changed this budget")).toBeVisible({ timeout: 20_000 });
  await expect(kwame.getByLabel("Place")).toHaveValue("Another hall");
  await kwame.reload();

  await admin.from("funding_requests").update({ status: "sent", sent_by: tre.id, sent_at: new Date().toISOString() }).eq("id", id);
  const noor = await persona(browser, "Sister Noor");
  await noor.goto(`/officer/funding/${id}`);
  await noor.waitForLoadState("networkidle");
  await noor.getByLabel(/^Hall/).fill("80");
  await noor.getByLabel("Note to the committee").fill("A smaller hall will do.");
  await change(740);
  await noor.getByRole("button", { name: "Approve the lower amount" }).click();
  await expect(noor.getByText("This budget has changed since you opened it")).toBeVisible({ timeout: 20_000 });
  expect((await admin.from("funding_requests").select("status, approved").eq("id", id).single()).data).toEqual({ status: "sent", approved: null });

  await admin.from("funding_requests").update({ status: "approved", approved: 200, decided_at: new Date().toISOString() }).eq("id", id);
  await admin.from("funding_lines").update({ approved: 200 }).eq("request_id", id);
  const fatima = await persona(browser, "Fatima");
  await fatima.goto(`/funding/${id}`);
  await fatima.waitForLoadState("networkidle");
  await fatima.getByLabel("How much, USD").fill("120,00");
  await fatima.getByRole("button", { name: "Yes, it arrived" }).click();
  await expect(fatima.getByText("USD 80.00 of what was approved has not.")).toBeVisible({ timeout: 20_000 });
  const { data: l } = await admin.from("funding_lines").select("id").eq("request_id", id).single();
  await admin.from("finance_entries").insert({ committee_id: tre.committee_id, campaign: title, entry_type: "out", amount: 120, note: `Hall short ${stamp}`, funding_id: id, funding_line_id: l!.id, created_by: tre.id });
  await fatima.reload();
  await expect(fatima.getByText("USD 0.00", { exact: true })).toBeVisible();
  await admin.from("funding_requests").update({ status: "reported", report: "It went well.", reported_by: tre.id, reported_at: new Date().toISOString() }).eq("id", id);
  await noor.goto(`/officer/funding/${id}`);
  await expect(noor.getByText("USD 120.00 spent of USD 120.00 that arrived.")).toBeVisible();
  await expect(noor.getByLabel("Sent back to IOU, USD")).toHaveCount(0);
  await noor.getByRole("button", { name: "Accept the report" }).click();
  await expect.poll(async () => (await admin.from("funding_requests").select("status, returned").eq("id", id).single()).data, { timeout: 20_000 }).toEqual({ status: "closed", returned: 0 });
  await fatima.goto(`/funding/${id}`);
  await fatima.getByRole("link", { name: "Use this budget again" }).click();
  await expect(fatima.getByLabel("Name of the programme")).toHaveValue(title, { timeout: 20_000 });
  await expect(fatima.getByLabel("Line 1: item")).toHaveValue("Hall");
});
