import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// Logging with evidence, the document library, the calendar link, check-in by QR and closing a semester.
// Local stack only: it writes records, and takes its own back out.
const isLocal = (u = "") => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(process.env.NEXT_PUBLIC_SUPABASE_URL) && isLocal(process.env.PLAYWRIGHT_BASE_URL)), "local stack only");
test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "none", { auth: { persistSession: false } });
const stamp = Date.now().toString(36);
const title = `E2E log ${stamp}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function persona(browser: Browser, name: string, page?: Page): Promise<Page> {
  const p = page ?? (await (await browser.newContext()).newPage());
  if (!page) await p.goto("/login");
  await p.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await p.waitForURL((url) => !url.pathname.startsWith("/login"));
  return p;
}
const pdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";

test.afterAll(async () => {
  const { data: logs } = await admin.from("activities").select("id").like("title", `%${stamp}`);
  const ids = (logs ?? []).map((l) => l.id);
  if (ids.length) {
    await admin.from("documents").delete().in("entity_id", ids);
    await admin.from("hours_log").delete().in("source_id", ids);
    await admin.from("activities").delete().in("id", ids);
  }
  await admin.from("meetings").delete().like("title", `%${stamp}`);
});

test("a member logs service, is warned about a repeat, adds evidence and can take a log back", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  const fill = async (name: string) => {
    await page.goto("/activities/new");
    await page.getByLabel("In a few words").fill(name);
    await page.getByLabel("Where").fill("Accra");
    await page.getByLabel("Kind", { exact: true }).selectOption("Other on-ground event");
    await page.getByLabel("What happened").fill("Helped two new members set up their logbooks.");
    await page.getByLabel("Just me").check();
    await page.getByRole("button", { name: "Save to my logbook" }).click();
  };
  await fill(title);
  await page.waitForURL(/\/activities(\?|$)/);
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row.getByText("No evidence yet")).toBeVisible();

  await fill(`E2E repeat ${stamp}`);
  await expect(page.getByText(`You already logged “${title}”`)).toBeVisible();
  await expect(page.getByLabel("In a few words")).toHaveValue(`E2E repeat ${stamp}`);
  await page.getByRole("button", { name: "It's different, save it" }).click();
  await page.waitForURL(/\/activities(\?|$)/);

  await page.getByRole("button", { name: `Remove E2E repeat ${stamp}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: `E2E repeat ${stamp}` })).toHaveCount(0);

  await row.locator('input[type="file"]').setInputFiles({ name: "helping.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("dialog").getByRole("button", { name: "Add to the log" }).click();
  await expect(row.getByText("Evidence attached")).toBeVisible({ timeout: 20_000 });

  // Hours and stage cannot be raised by going around the page.
  const { data } = await admin.from("activities").select("lifecycle_status").eq("title", title).single();
  expect(data?.lifecycle_status).toBe("logged");
  await page.context().close();
});

test("the library shows each person their own files, and refuses the rest", async ({ browser, request }) => {
  const [amina, kwame, noor] = await Promise.all([persona(browser, "Amina"), persona(browser, "Kwame"), persona(browser, "Sister Noor")]);
  await amina.goto("/documents?q=helping");
  await expect(amina.getByRole("link", { name: "helping.jpg", exact: true })).toBeVisible();

  await kwame.goto("/documents?folder=receipts");
  const receipt = kwame.getByRole("link", { name: /^Download Receipt/ }).first();
  const href = (await receipt.getAttribute("href"))!;
  expect((await kwame.request.get(href)).status()).toBe(200);
  // A member has no business in the ledger, and signed out there is nothing at all.
  expect((await amina.request.get(href)).status()).toBe(404);
  expect((await request.get(href)).status()).toBe(401);

  await kwame.goto("/documents?folder=archive");
  const paper = await kwame.request.get((await kwame.getByRole("link", { name: /^Download Terms/ }).getAttribute("href"))!);
  expect(pdf(await paper.body())).toBe(true);

  await noor.goto("/documents?folder=evidence");
  await expect(noor.getByRole("list", { name: "Files" }).getByRole("listitem").first()).toBeVisible();
  await noor.goto("/documents?q=helping");
  await expect(noor.getByText("Nothing matches")).toBeVisible();
  await Promise.all([amina, kwame, noor].map((p) => p.context().close()));
});

test("a calendar link works without signing in, until it is turned off", async ({ browser, request }) => {
  const page = await persona(browser, "Amina");
  await page.goto("/profile");
  await page.getByRole("button", { name: "Set it up" }).click();
  const field = page.getByLabel("Or paste this address into any calendar app");
  await expect(field).toHaveValue(/\/api\/calendar\/[0-9a-f]{48}\.ics$/);
  const path = new URL(await field.inputValue()).pathname;
  const feed = await request.get(path);
  expect(feed.headers()["content-type"]).toContain("text/calendar");
  const text = await feed.text();
  expect(text.match(/BEGIN:VEVENT/g)!.length).toBeGreaterThan(0);
  expect(text).toContain("END:VCALENDAR");
  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByRole("button", { name: "Set it up" })).toBeVisible();
  expect((await request.get(path)).status()).toBe(404);
  expect((await request.get("/api/calendar/nonsense")).status()).toBe(404);
  await page.context().close();
});

test("scanning the check-in code signs a member in and brings them back to it", async ({ browser }) => {
  const kwame = await persona(browser, "Kwame");
  await kwame.goto("/admin/meetings");
  const code = "KENTE7";
  const { data: chair } = await admin.from("profiles").select("id, committee_id").eq("full_name", "Kwame Boateng").single();
  const { data: meeting, error } = await admin.from("meetings").insert({ committee_id: chair!.committee_id, title: `E2E check-in ${stamp}`, scheduled_at: new Date().toISOString(), location: "Room 2", status: "scheduled", created_by: chair!.id, chair_id: chair!.id }).select("id").single();
  expect(error).toBeNull();
  await kwame.goto(`/meetings/${meeting!.id}`);
  await kwame.getByLabel("How", { exact: true }).selectOption("code");
  await kwame.getByLabel("Code (if used)").fill(code);
  await kwame.getByRole("button", { name: "Open check-in now" }).click();
  await kwame.getByRole("link", { name: "Show the check-in QR code" }).click();
  await kwame.getByLabel("Code").fill("WRONG1");
  await kwame.getByRole("button", { name: "Show the screen" }).click();
  await expect(kwame.getByText("That is not this meeting's code.")).toBeVisible();
  await kwame.getByLabel("Code").fill(code);
  await kwame.getByRole("button", { name: "Show the screen" }).click();
  await expect(kwame.getByRole("img", { name: "QR code that opens check-in" })).toBeVisible();

  const phone = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await phone.goto(`/meetings/live?code=${code}`);
  await expect(phone).toHaveURL(/\/login/);
  await persona(browser, "Amina", phone);
  await expect(phone).toHaveURL(new RegExp(`/meetings/live\\?code=${code}`));
  await expect(phone.locator('input[name="sessionCode"]').first()).toHaveValue(code);
  await phone.goto(`/admin/meetings/${meeting!.id}/check-in?code=${code}`);
  await expect(phone.getByRole("img", { name: "QR code that opens check-in" })).toHaveCount(0);
  await Promise.all([kwame, phone].map((p) => p.context().close()));
});

test("closing a semester files its record, locks it, and the next one can start", async ({ browser }) => {
  const noor = await persona(browser, "Sister Noor");
  const { data: c } = await admin.from("committees").select("id, semester_start, semester_end").eq("slug", "nairobi-sc").single();
  try {
    await noor.goto("/officer/committees?c=nairobi-sc");
    await noor.getByLabel("A note for the record").fill("E2E closing note");
    await noor.getByRole("checkbox", { name: /I understand/ }).check();
    await noor.getByRole("button", { name: "Close the semester" }).click();
    await expect(noor.getByRole("heading", { name: "Start the next semester" })).toBeVisible({ timeout: 45_000 });

    for (const kind of ["Semester record", "Semester logbook"]) {
      const file = await noor.request.get((await noor.getByRole("link", { name: new RegExp(`^Download ${kind}`) }).getAttribute("href"))!);
      expect(file.status()).toBe(200);
      const body = await file.body();
      expect(kind === "Semester record" ? pdf(body) : body.subarray(0, 2).toString() === "PK").toBe(true);
    }
    await noor.getByRole("button", { name: "Start semester" }).click();
    await expect(noor.getByRole("heading", { name: "1 February 2027 to 30 June 2027" })).toBeVisible({ timeout: 15_000 });
  } finally {
    const { data: closed } = await admin.from("committee_semesters").select("id").eq("committee_id", c!.id).eq("note", "E2E closing note");
    const ids = (closed ?? []).map((s) => s.id);
    if (ids.length) {
      await admin.from("documents").delete().in("entity_id", ids);
      await admin.from("committee_semesters").delete().in("id", ids);
    }
    await admin.from("committees").update({ semester_start: c!.semester_start, semester_end: c!.semester_end }).eq("id", c!.id);
  }
  await noor.context().close();

  // Members have no such page.
  const amina = await persona(browser, "Amina");
  await amina.goto("/admin/semester");
  await expect(amina).not.toHaveURL(/admin\/semester/);
  await amina.context().close();
});

test("dark mode stays on in the workspace and never reaches the public site", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  await page.goto("/profile");
  await page.getByRole("main").getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.goto("/about");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.context().close();
});
