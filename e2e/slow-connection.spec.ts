import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// A bad connection, an impatient second press and a big camera photo must never lose or double what someone saved.
// Local stack only: it adds a request, two logs and a task, then takes them away.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");

const mark = `E2E slow ${Date.now()}`;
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
  if (!admin) return;
  await admin.from("officer_requests").delete().like("title", `${mark}%`);
  await admin.from("activities").delete().like("title", `${mark}%`);
  await admin.from("planning_items").delete().like("title", `${mark}%`);
});

test("a dropped connection keeps the words, and two presses send one request", async ({ browser }) => {
  const page = await persona(browser, "Kwame Boateng");
  await page.goto("/requests");
  await page.waitForLoadState("networkidle");
  const title = page.getByLabel("In a few words");
  await title.fill(`${mark} request`);
  await page.getByLabel("Details").fill("We would like a speaker for the open day.");
  const send = page.getByRole("button", { name: "Send to the SC Officers" });

  await page.route("**/requests", (r) => (r.request().method() === "POST" ? r.abort("internetdisconnected") : r.continue()));
  await send.click();
  await expect(page.getByText("What you typed is still here")).toBeVisible();
  await expect(title).toHaveValue(`${mark} request`);

  await page.unroute("**/requests");
  await send.evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(page.getByText("Sent to the SC Officers")).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1000);
  const { data } = await admin.from("officer_requests").select("id").eq("title", `${mark} request`);
  expect(data).toHaveLength(1);
});

test("a camera photo over 4 MB goes in with the log", async ({ browser }) => {
  const page = await persona(browser, "Amina Mensah");
  await page.goto("/activities/new");
  await page.waitForLoadState("networkidle");
  // Noise barely compresses, like a detailed photo.
  const base64 = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 3000;
    c.height = 2200;
    const ctx = c.getContext("2d")!;
    const image = ctx.createImageData(c.width, c.height);
    for (let y = 0; y < c.height; y += 1)
      for (let x = 0; x < c.width; x += 1) {
        const v = ((x >> 2) * 7919 + (y >> 2) * 104729) % 251;
        image.data.set([v, (v * 3) % 256, (v * 7) % 256, 255], (y * c.width + x) * 4);
      }
    ctx.putImageData(image, 0, 0);
    return c.toDataURL("image/jpeg", 1).split(",")[1]!;
  });
  const photo = Buffer.from(base64, "base64");
  expect(photo.length).toBeGreaterThan(4 * 1024 * 1024);
  await page.getByLabel("In a few words").fill(`${mark} photo`);
  await page.getByLabel("Date").fill("2026-11-03");
  await page.getByLabel("Where").fill("Accra");
  await page.getByLabel("What happened").fill("We set up the stall and spoke to students.");
  await page.getByLabel("Just me").check();
  await page.locator("#file").setInputFiles({ name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: photo });
  await page.getByRole("button", { name: "Save to my logbook" }).click();
  await page.waitForURL(/\/activities\?message=/, { timeout: 30_000 });
  const { data } = await admin.from("activities").select("id").eq("title", `${mark} photo`).single();
  const { count } = await admin.from("documents").select("id", { count: "exact", head: true }).eq("entity_id", data!.id);
  expect(count).toBe(1);
});

test("a log kept offline clears the form and is sent once", async ({ browser }) => {
  const page = await persona(browser, "Amina Mensah");
  await page.goto("/activities/new");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("In a few words").fill(`${mark} offline`);
  await page.getByLabel("Date").fill("2026-11-04");
  await page.getByLabel("Where").fill("Accra");
  await page.getByLabel("What happened").fill("We cleaned the hall after the lecture.");
  await page.getByLabel("Just me").check();
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Save to my logbook" }).evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(page.getByText("One log is kept on this device")).toBeVisible();
  await expect(page.getByLabel("In a few words")).toHaveValue("");
  await page.context().setOffline(false);
  await expect
    .poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      return (await admin.from("activities").select("id").eq("title", `${mark} offline`)).data?.length;
    }, { timeout: 30_000 })
    .toBe(1);
});

test("whoever looks after a task marks it done, and nobody else sees the button", async ({ browser }) => {
  const { data: people } = await admin.from("profiles").select("id, email, committee_id").in("email", ["amina.mensah@demo.scos.app", "kwame.boateng@demo.scos.app"]);
  const amina = people!.find((p) => p.email.startsWith("amina"))!;
  const kwame = people!.find((p) => p.email.startsWith("kwame"))!;
  await admin.from("planning_items").insert({ committee_id: amina.committee_id, title: `${mark} task`, category: "Task", description: "Print fifty flyers", status: "planned", owner_id: amina.id, created_by: kwame.id });
  const card = (p: Page) => p.getByRole("article").filter({ hasText: `${mark} task` });
  const chair = await persona(browser, "Kwame Boateng");
  await chair.goto("/planning");
  await expect(card(chair)).toBeVisible();
  await expect(card(chair).getByRole("button", { name: "Mark done" })).toHaveCount(0);
  const page = await persona(browser, "Amina Mensah");
  await page.goto("/planning");
  await page.waitForLoadState("networkidle");
  await card(page).getByRole("button", { name: "Mark done" }).click();
  await expect(page.getByRole("region", { name: "Done" }).getByRole("article").filter({ hasText: `${mark} task` })).toBeVisible({ timeout: 15_000 });
});
