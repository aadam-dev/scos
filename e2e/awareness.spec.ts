import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Awareness Month, end to end, by role: a member adds photo evidence and tags
 * the chair, the chair confirms, the secretary writes the required sections and
 * sends it for sign-off, the chair submits, and the officer accepts.
 *
 * Runs only against a LOCAL stack: the app on PLAYWRIGHT_BASE_URL (localhost)
 * with demo persona sign-in on, and a local Supabase. It opens its own cycle and
 * sets Fatima as secretary there, so it must never touch a shared database.
 *
 *   source <local env>; PLAYWRIGHT_BASE_URL=http://localhost:3100 \
 *     E2E_AWARENESS=1 npx playwright test e2e/awareness.spec.ts
 */

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url);
const enabled = process.env.E2E_AWARENESS === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && Boolean(SERVICE_KEY);

test.describe.configure({ mode: "serial" });
test.skip(!enabled, "Needs E2E_AWARENESS=1, a local PLAYWRIGHT_BASE_URL and a local Supabase");

const PERSONA = {
  member: "Amina Mensah",
  chair: "Kwame Boateng",
  secretary: "Fatima Diallo",
  officer: "Sister Noor",
} as const;

let admin: SupabaseClient;
let cycleId = "";
const title = `E2E school talk ${Date.now()}`;

async function signIn(browser: Browser, who: keyof typeof PERSONA): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${PERSONA[who]}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

async function writeSection(page: Page, heading: string, text: string) {
  const section = page.locator("section", { has: page.getByRole("heading", { name: heading, exact: true }) });
  await section.getByRole("button", { name: /^(Write|Edit)$/ }).click();
  const editor = section.locator('[aria-label="Section text"]');
  await editor.click();
  await page.keyboard.type(text);
  await expect(section.getByText("Saved", { exact: true })).toBeVisible({ timeout: 15_000 });
  await section.getByRole("button", { name: "Done" }).click();
  // "Done" marks the section complete on the server; wait until it has closed.
  await expect(section.getByRole("button", { name: "Edit" })).toBeVisible({ timeout: 15_000 });
}

/** A real JPEG, drawn in the page, so the browser-side compressor can decode it. */
async function samplePhoto(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 600;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#1f6f50";
    g.fillRect(0, 0, 900, 600);
    g.fillStyle = "#fff";
    g.font = "56px sans-serif";
    g.fillText("School talk", 260, 320);
    const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.85));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  });
  return Buffer.from(base64, "base64");
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: noor } = await admin.from("profiles").select("id").eq("full_name", PERSONA.officer).maybeSingle();
  const today = new Date();
  const later = (days: number) => new Date(today.getTime() + days * 86_400_000).toISOString();
  const { data, error } = await admin
    .from("awareness_cycles")
    .insert({
      title: `E2E Awareness ${today.toISOString().slice(0, 16)}`,
      theme: "Automated test",
      starts_on: later(-3).slice(0, 10),
      ends_on: later(20).slice(0, 10),
      deadline: later(30),
      opened_by: noor?.id ?? null,
      photo_consent_required: true,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`Couldn't open a test cycle: ${error?.message}`);
  cycleId = data.id;
});

test.afterAll(async () => {
  if (cycleId) await admin.from("awareness_cycles").delete().eq("id", cycleId);
});

test("member adds photo evidence and tags the chair", async ({ browser }) => {
  const page = await signIn(browser, "member");
  await page.goto("/awareness");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Date").fill(new Date().toISOString().slice(0, 10));
  await page.getByLabel("Where").fill("Achimota School, Accra");
  await page.getByLabel("People reached (estimate)").fill("120");
  await page.getByLabel("What happened").fill("A talk for SHS 2 students on serving the community, followed by questions.");

  await page.getByPlaceholder("Find a teammate").fill("Kwame");
  await page.getByRole("checkbox", { name: PERSONA.chair }).check();

  await page.locator('input[type="file"][accept="image/*"]').setInputFiles({
    name: "school-talk.jpg",
    mimeType: "image/jpeg",
    buffer: await samplePhoto(page),
  });
  await page.getByLabel("Caption").last().fill("Students at Achimota School during the talk");
  // No faces in the sample photo, so no consent step is needed.
  await page.getByRole("button", { name: "Save and mark ready" }).click();
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 20_000 });

  const { data: entry } = await admin.from("awareness_entries").select("id, status, kind").eq("title", title).single();
  expect(entry?.status).toBe("ready");
  expect(entry?.kind).toBe("team_activity");
  const { count } = await admin
    .from("documents")
    .select("id", { count: "exact", head: true })
    .eq("entity_type", "awareness_entry")
    .eq("entity_id", entry!.id);
  expect(count).toBe(1);
  await page.context().close();
});

test("tagged chair confirms taking part", async ({ browser }) => {
  const page = await signIn(browser, "chair");
  await page.goto("/awareness");
  const card = page.locator("li, article, div").filter({ hasText: title }).filter({ has: page.getByRole("button", { name: "I took part" }) }).last();
  await card.getByRole("button", { name: "I took part" }).click();
  await expect(page.getByRole("button", { name: "I took part" })).toHaveCount(0, { timeout: 15_000 });
  await page.context().close();
});

test("secretary writes the required sections and sends it to the chair", async ({ browser }) => {
  const page = await signIn(browser, "secretary");
  // No demo persona is a secretary: make Fatima one on this local stack.
  await admin.from("profiles").update({ role: "secretary" }).eq("full_name", PERSONA.secretary);
  await page.goto("/awareness/report");
  await writeSection(page, "Executive summary", "We reached 120 students at Achimota School with a talk on service.");
  await writeSection(page, "Challenges and lessons", "Booking the hall took three weeks; next time we book in the first week.");
  const send = page.getByRole("button", { name: "Send to the chair for sign-off" });
  await expect(async () => {
    await page.reload();
    await expect(send).toBeEnabled({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await send.click();
  await expect(page.getByText("Waiting for the chair to sign off.")).toBeVisible({ timeout: 15_000 });
  await page.context().close();
});

test("chair signs off and the report goes to the officers", async ({ browser }) => {
  const page = await signIn(browser, "chair");
  await page.goto("/awareness/report");
  await page.getByRole("button", { name: "Approve and submit" }).click();
  await expect
    .poll(async () => (await admin.from("awareness_reports").select("status").eq("cycle_id", cycleId).single()).data?.status, { timeout: 20_000 })
    .toBe("submitted");
  const { data: report } = await admin.from("awareness_reports").select("id, version, prepared_by, chair_approved_by").eq("cycle_id", cycleId).single();
  expect(report?.version).toBe(1);
  expect(report?.chair_approved_by).not.toBe(report?.prepared_by);
  // The record PDF is filed straight after the status change.
  await expect
    .poll(
      async () =>
        (
          await admin
            .from("documents")
            .select("id", { count: "exact", head: true })
            .eq("entity_type", "awareness_report")
            .eq("entity_id", report!.id)
            .eq("kind", "report_pdf")
        ).count,
      { timeout: 30_000 },
    )
    .toBe(1);
  await page.context().close();
});

test("officer sees it in the tracker and accepts it", async ({ browser }) => {
  const page = await signIn(browser, "officer");
  await page.goto(`/officer/awareness?cycle=${cycleId}`);
  await expect(page.getByText(/1 of \d+/).first()).toBeVisible({ timeout: 15_000 });
  const { data: report } = await admin.from("awareness_reports").select("id").eq("cycle_id", cycleId).single();
  await page.goto(`/officer/awareness/${report!.id}`);
  await page.getByRole("button", { name: "Accept" }).click();
  await expect
    .poll(async () => (await admin.from("awareness_reports").select("status").eq("id", report!.id).single()).data?.status, { timeout: 20_000 })
    .toBe("accepted");
  const pdf = await page.request.get(`/api/awareness/reports/${report!.id}/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  await page.context().close();
});
