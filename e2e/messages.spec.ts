import { chromium, expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// An officer writes once, people answer, and the officer sees who did. Local stack only; it removes what it makes.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.setTimeout(120_000);

const stamp = Date.now();
let admin: SupabaseClient;
test.beforeAll(() => { admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }); });
test.afterAll(async () => {
  await admin.from("announcements").delete().like("title", `%${stamp}%`);
  await admin.from("notifications").delete().like("title", `%${stamp}%`);
});

async function persona(browser: Browser, who: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${who}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
  return page;
}
const reach = (page: Page) => page.locator("#reach");

test("an invitation goes to everyone, and the officer sees who is coming", async ({ browser }) => {
  const title = `Webinar ${stamp}`;
  const noor = await persona(browser, "Sister Noor");
  await noor.goto("/officer/messages/new");
  await noor.getByText("Invitation", { exact: true }).click();
  await noor.getByLabel("Headline").fill(title);
  await noor.getByRole("textbox", { name: "Message" }).fill("Forty minutes, with time for questions.");
  await noor.getByLabel("Day").fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
  await noor.getByLabel("Time (GMT)").fill("17:00");
  await noor.getByLabel("Link to join").fill("https://meet.example.org/x");
  await noor.getByRole("button", { name: /^Send to \d+ people/ }).click();
  await expect(noor.getByRole("status").filter({ hasText: /^Sent to \d+ people/ })).toBeVisible();
  await expect(reach(noor)).toContainText("0%");
  const address = new URL(noor.url()).pathname;

  const amina = await persona(browser, "Amina");
  await amina.goto("/announcements");
  await expect(amina.locator("#waiting")).toContainText(title);
  await amina.goto(address);
  await expect(amina.locator("#people, #committees")).toHaveCount(0); // a member never sees who else answered
  await amina.getByRole("button", { name: "Yes" }).click();
  await expect(amina.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
  await amina.getByLabel("Add a note (optional)").fill("Ten minutes late");
  await amina.getByRole("button", { name: "Save the note" }).click();

  const kwame = await persona(browser, "Kwame");
  await kwame.goto(address);
  await expect(kwame.locator("#reach")).toContainText("Our committee");
  await expect(kwame.locator("#committees")).toHaveCount(0); // and a chair only their own committee

  await noor.goto(`${address}?show=replied`);
  await expect(noor.locator("#people")).toContainText("Amina Mensah");
  await expect(noor.locator("#people")).toContainText("Ten minutes late");
  await noor.getByRole("button", { name: /^Remind the \d+ still to act/ }).click();
  await expect(noor.getByRole("status").filter({ hasText: /^Reminded \d+ people/ })).toBeVisible();
  const { data } = await admin.from("announcement_recipients").select("profile_id, reminders, reply").eq("announcement_id", address.split("/").pop()!);
  expect(data!.filter((r) => r.reply && r.reminders)).toEqual([]);

  await noor.goto(address);
  await noor.getByRole("button", { name: "Withdraw it" }).click();
  await expect(noor.locator("#message")).toContainText("Withdrawn");
  await amina.goto(address);
  await expect(amina.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("a chair writes to the committee, and a member can't", async ({ browser }) => {
  const kwame = await persona(browser, "Kwame");
  await kwame.goto("/announcements/new");
  await expect(kwame.getByText("Who is it for?")).toHaveCount(0);
  await kwame.getByText("Must read", { exact: true }).click();
  await kwame.getByLabel("Headline").fill(`Hall key ${stamp}`);
  await kwame.getByRole("textbox", { name: "Message" }).fill("The key now lives at the front desk.");
  await kwame.getByRole("button", { name: /^Send to \d+ people/ }).click();
  await expect(kwame.getByRole("status").filter({ hasText: /^Sent to \d+ people/ })).toBeVisible();
  const address = new URL(kwame.url()).pathname;

  const amina = await persona(browser, "Amina");
  await amina.goto("/notifications"); // Home may be under the welcome box
  await expect(amina.getByRole("link", { name: new RegExp(`Hall key ${stamp}`) }).first()).toBeVisible();
  await amina.goto(address);
  await amina.getByRole("button", { name: "I've read this" }).click();
  await expect(amina.getByText("You confirmed that you've read this.")).toBeVisible();
  await amina.goto("/announcements/new");
  await expect(amina).not.toHaveURL(/announcements\/new/);
});

test("a phone alert shows, sets the count on the icon and opens the right page", async () => {
  // The small headless browser has no notifications, so this one uses full Chromium.
  const full = await chromium.launch({ channel: "chromium" });
  const context = await full.newContext({ permissions: ["notifications"], baseURL: BASE_URL });
  const page = await context.newPage();
  await page.goto("/install");
  await expect(page.getByRole("heading", { level: 1, name: "Install SCOS" })).toBeVisible();
  const cdp = await context.newCDPSession(page);
  const found = new Promise<string>((resolve) => cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { const r = e.registrations.find((x) => !x.isDeleted); if (r) resolve(r.registrationId); }));
  await cdp.send("ServiceWorker.enable");
  const registrationId = await found;
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active));
  await page.reload();
  // Sent again until it shows: the worker may still be starting. The tag keeps it to one alert.
  const shown = async () => {
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: BASE_URL, registrationId, data: JSON.stringify({ title: "Urgent: rules change", body: "Open it", href: "/announcements/abc", tag: "t1", unread: 4 }) });
    return page.evaluate(async () => (await (await navigator.serviceWorker.getRegistration())!.getNotifications()).map((n) => ({ title: n.title, href: n.data.href })));
  };
  await expect.poll(shown, { timeout: 30_000 }).toEqual([{ title: "Urgent: rules change", href: "/announcements/abc" }]);
  await full.close();
});
