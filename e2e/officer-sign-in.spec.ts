import { expect, test, type Browser } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Naming an officer, and that person's first visit. Local stack only; it removes what it makes.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.setTimeout(150_000);

const email = `e2e.officer.${Date.now()}@example.org`;
const password = `T-${crypto.randomUUID()}`;
let admin: SupabaseClient;
let user = "";

/** Google can't be used in a test, so the session is made the same way SCOS stores one. */
async function signedIn(browser: Browser) {
  const jar: { name: string; value: string }[] = [];
  const client = createServerClient(SUPABASE_URL, ANON_KEY, { cookies: { getAll: () => jar, setAll: (all) => void jar.push(...all.map(({ name, value }) => ({ name, value }))) } });
  expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
  const context = await browser.newContext();
  await context.addCookies(jar.map((c) => ({ ...c, url: BASE_URL })));
  return context.newPage();
}

test.beforeAll(() => { admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } }); });
test.afterAll(async () => {
  await admin.from("officer_invites").delete().eq("email", email);
  if (user) await admin.auth.admin.deleteUser(user);
});

test("an officer names another, who is one from their first sign-in", async ({ browser }) => {
  const desk = await (await browser.newContext()).newPage();
  await desk.goto("/login");
  await desk.getByRole("button", { name: /^Sister Noor/ }).click();
  await desk.waitForURL((u) => !u.pathname.startsWith("/login"));
  await desk.goto("/officer");
  const invite = desk.locator("#invite");
  await invite.getByLabel("Their email").fill(email);
  await invite.getByRole("button", { name: "Add" }).click();
  await expect(invite.getByText("the first time they sign in with Google")).toBeVisible();
  const listed = invite.getByRole("listitem").filter({ hasText: email });
  await expect(listed).toContainText("Not signed in yet");

  // Changed their mind, then named them again.
  await listed.getByRole("button", { name: /Take/ }).click();
  await expect(listed).toHaveCount(0);
  await invite.getByLabel("Their email").fill(email);
  await invite.getByRole("button", { name: "Add" }).click();
  await expect(listed).toHaveCount(1);

  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Test Officer" } });
  user = made.data.user?.id ?? "";
  const page = await signedIn(browser);
  await page.goto("/dashboard");
  await page.waitForURL("**/orientation");
  await expect(page.getByRole("heading", { level: 1, name: "How you look after the committees" })).toBeVisible();
  await page.getByLabel("I have read what is mine to do, and I agree.").check();
  await page.getByRole("button", { name: "Finish orientation" }).click();
  await page.waitForURL("**/onboarding**");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"));

  for (const path of ["/dashboard", "/officer", "/officer/committees", "/officer/messages/new", "/officer/funding", "/officer/forms", "/officer/awareness", "/officer/audit", "/officer/report", "/your-role", "/activities", "/meetings"]) {
    const r = await page.goto(path);
    expect(r?.status(), path).toBeLessThan(400);
    await expect(page.locator("#main h1"), path).toBeAttached();
    expect(new URL(page.url()).pathname, path).toBe(path);
  }
  // Their home is not a committee, so it is on no list.
  await page.goto("/officer/committees");
  await expect(page.locator("#main").getByText("SC Office", { exact: true })).toHaveCount(0);
  await page.goto("/officer/messages/new");
  await expect(page.locator("#main").getByText("SC Office", { exact: true })).toHaveCount(0);
  await page.goto("/committees");
  await expect(page.getByText("SC Office", { exact: true })).toHaveCount(0);
  expect((await page.goto("/committees/sc-office"))?.status()).toBe(404);
  await page.goto("/dashboard");
  await page.screenshot({ path: "test-results/new-officer-home.png", fullPage: true });

  await desk.reload();
  await expect(listed).toHaveCount(0);
});
