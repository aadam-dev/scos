import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// The offline worker must never answer a signed-in page from its cache while online,
// and must forget kept pages at sign-in/out (D-11). Local stack only.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(process.env.PLAYWRIGHT_BASE_URL ?? "") && SERVICE_KEY), "local stack only");

test("a second visit shows today's data and sign-out leaves no pages behind", async ({ browser }) => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: /^Kwame Boateng/ }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.waitForFunction(async () => Boolean(await navigator.serviceWorker.getRegistration()?.then((r) => r?.active)), null, { timeout: 15_000 });

  const { data: me } = await admin.from("profiles").select("id, committee_id").eq("full_name", "Kwame Boateng").single();
  const title = `SW check ${Date.now()}`;
  await page.goto("/announcements");
  await page.goto("/announcements"); // second visit, worker active
  await expect(page.getByText(title)).toHaveCount(0);
  const { error } = await admin.from("announcements").insert({ scope: "committee", committee_id: me!.committee_id, created_by: me!.id, title, body: "Fresh?", published_at: new Date().toISOString() });
  expect(error?.message).toBeUndefined();
  await page.goto("/announcements");
  await expect(page.getByText(title)).toBeVisible();

  await page.goto("/activities/new"); // the one page kept for offline use
  const kept = await page.evaluate(async () => (await (await caches.open("scos-shell-v2")).keys()).map((r) => new URL(r.url).pathname).filter((p) => !p.startsWith("/_next/")));
  expect(kept).toEqual(["/activities/new"]);

  // Offline, the logbook form still opens from the kept copy; other pages are not kept.
  await context.setOffline(true);
  await page.goto("/activities/new");
  await expect(page.locator("form").first()).toBeVisible();
  await context.setOffline(false);

  await page.getByRole("button", { name: "Sign out" }).first().click();
  await page.waitForURL(/\/login/);
  await expect
    .poll(async () => page.evaluate(async () => (await (await caches.open("scos-shell-v2")).keys()).map((r) => new URL(r.url).pathname).filter((p) => !p.startsWith("/_next/"))))
    .toEqual([]);
  await admin.from("announcements").delete().eq("title", title);
  await context.close();
});

test("a log written offline is sent once, by the person who wrote it, without background sync", async ({ browser }) => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const context = await browser.newContext();
  // As on an iPhone.
  await context.addInitScript(() => { delete (window as { SyncManager?: unknown }).SyncManager; });
  const page = await context.newPage();
  const signIn = async (who: string) => {
    await page.goto("/login");
    await page.getByRole("button", { name: new RegExp(`^${who}`) }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
  };
  const title = `Offline ${Date.now()}`;
  const stored = async () => (await admin.from("activities").select("id, created_by").eq("title", title)).data ?? [];
  const kept = page.getByText(/One log is kept on this device/);
  try {
    await signIn("Amina");
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active));
    await page.goto("/activities/new");
    await page.getByLabel("In a few words").fill(title);
    await page.getByLabel("Where").fill("Accra");
    await page.getByLabel("Just me").check();
    await page.getByLabel("What happened").fill("Written with no connection.");
    // Leaves the sending to a later visit, so the wrong person gets a chance first.
    await context.route("**/api/offline/activities", (r) => r.abort());
    await context.setOffline(true);
    await page.getByRole("button", { name: "Save to my logbook" }).click();
    await expect(page.getByText(/You're offline, so this is kept/)).toBeVisible();
    await context.setOffline(false);
    await page.waitForTimeout(1500);
    await context.unroute("**/api/offline/activities");
    const early = await stored(); // the worker's own requests may pass the block above
    if (!early.length) {
      await context.clearCookies();
      await signIn("Kwame");
      await page.goto("/activities/new");
      await expect(kept).toBeVisible();
      await page.waitForTimeout(2000);
      expect(await stored()).toEqual([]);
      await context.clearCookies();
      await signIn("Amina");
    }
    await expect.poll(stored, { timeout: 20_000 }).toHaveLength(1);
    const { data: amina } = await admin.from("profiles").select("id").eq("full_name", "Amina Mensah").single();
    expect((await stored())[0]!.created_by).toBe(amina!.id);
    await page.goto("/activities/new");
    await expect(kept).toHaveCount(0);
  } finally {
    await admin.from("activities").delete().eq("title", title);
    await admin.from("notifications").delete().like("body", `%${title}%`);
    await context.close();
  }
});
