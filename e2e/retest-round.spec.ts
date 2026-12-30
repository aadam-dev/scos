import { expect, test, type Browser, type Dialog, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// What the independent retest found: handover for people who already hold a position, words lost on a refresh or a
// link, and a head count members couldn't see. Local stack only; it puts everything back.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");

const mark = `E2E retest ${Date.now()}`;
let admin: SupabaseClient;
let home: string;
let kwame: string;

async function persona(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data } = await admin.from("profiles").select("id, committee_id").eq("email", "kwame.boateng@demo.scos.app").single();
  home = data!.committee_id;
  kwame = data!.id;
});
test.afterAll(async () => {
  await admin?.from("meetings").delete().like("title", `${mark}%`);
});

test("the committee can be handed to people who already hold a position", async ({ browser }) => {
  const { data: before } = await admin.from("profiles").select("id, full_name, role, position").eq("committee_id", home).eq("membership_status", "active").neq("platform_role", "officer");
  const next = before!.filter((p) => p.role === "member").slice(0, 2);
  await admin.from("profiles").update({ position: "vice_chair" }).eq("id", next[0]!.id);
  await admin.from("profiles").update({ position: "treasurer" }).eq("id", next[1]!.id);
  try {
    const page = await persona(browser, "Kwame Boateng");
    await page.goto("/admin/handover");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("New semester").fill(mark);
    await page.getByLabel("New chair").selectOption(next[0]!.id);
    await page.getByLabel("New secretary").selectOption(next[1]!.id);
    await page.getByLabel("I have agreed this with the people named here.").check();
    await page.locator("#pass-on button[type=submit]").click();
    await expect.poll(async () => (await admin.from("profiles").select("id, role").eq("committee_id", home).in("role", ["chair", "secretary"]).neq("platform_role", "officer").order("role")).data, { timeout: 20_000 })
      .toEqual([{ id: next[0]!.id, role: "chair" }, { id: next[1]!.id, role: "secretary" }]);
  } finally {
    for (const p of before!) await admin.from("profiles").update({ role: p.role, position: p.position }).eq("id", p.id);
  }
});

test("minutes being written are not lost to a refresh or a link, and members see how many came", async ({ browser }) => {
  const id = crypto.randomUUID();
  await admin.from("meetings").insert({ id, committee_id: home, title: `${mark} meeting`, status: "completed", scheduled_at: new Date(Date.now() - 3_600_000).toISOString(), visibility: "committee", created_by: kwame, chair_id: kwame });
  const { data: people } = await admin.from("profiles").select("id").eq("committee_id", home).eq("membership_status", "active").neq("email", "amina.mensah@demo.scos.app").limit(3);
  const { error } = await admin.from("attendance").insert(people!.map((p) => ({ meeting_id: id, member_id: p.id, status: "present", marked_via: "button" })));
  expect(error).toBeNull();

  const page = await persona(browser, "Kwame Boateng");
  await page.goto(`/admin/meetings/${id}/minutes`);
  await page.waitForLoadState("networkidle");
  const notes = page.locator("[name=closingNotes]");
  await notes.fill("We agreed the reading day.");
  const asked: string[] = [];
  const stay = (d: Dialog) => {
    asked.push(d.type());
    void d.dismiss();
  };
  page.on("dialog", stay);
  await page.locator('a[href^="/"]:visible').first().click();
  await expect.poll(() => asked).toEqual(["confirm"]);
  await expect(notes).toHaveValue("We agreed the reading day.");
  await page.evaluate(() => location.reload());
  await expect.poll(() => asked).toEqual(["confirm", "beforeunload"]);
  await expect(notes).toHaveValue("We agreed the reading day.");
  // Once saved, nothing asks any more.
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved.")).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(notes).toHaveValue("We agreed the reading day.");
  expect(asked).toHaveLength(2);

  const member = await persona(browser, "Amina Mensah");
  await member.goto("/meetings/archive");
  await expect(member.getByRole("listitem").filter({ hasText: `${mark} meeting` }).first()).toContainText("3 present");
});

test("report text typed with no connection is sent when it returns, or when a link is followed", async ({ browser }) => {
  test.skip(process.env.E2E_AWARENESS !== "1", "needs an open Awareness Month");
  const page = await persona(browser, "Kwame Boateng");
  await page.goto("/awareness/report");
  await page.waitForLoadState("networkidle");
  const section = page.locator("section").filter({ has: page.getByRole("button", { name: /^(Write|Edit)$/ }) }).last();
  await section.getByRole("button", { name: /^(Write|Edit)$/ }).click();
  const text = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(text).toBeVisible();
  const saved = async (words: string) => JSON.stringify((await admin.from("awareness_report_sections").select("body")).data).includes(words);
  await page.context().setOffline(true);
  await text.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(` ${mark} offline`);
  await expect(page.getByText("That didn't go through").first()).toBeVisible({ timeout: 15_000 });
  await page.context().setOffline(false);
  await expect.poll(() => saved(`${mark} offline`), { timeout: 20_000 }).toBe(true);
  // Straight to another page, before the pause that saves.
  await page.keyboard.type(" and a last word");
  await page.locator('a[href="/dashboard"]:visible').first().click();
  await page.waitForURL("**/dashboard");
  await expect.poll(() => saved(`${mark} offline and a last word`), { timeout: 20_000 }).toBe(true);
});

test("words typed on an old copy never replace what someone else wrote since", async ({ browser }) => {
  test.skip(process.env.E2E_AWARENESS !== "1", "needs an open Awareness Month");
  const page = await persona(browser, "Kwame Boateng");
  await page.goto("/awareness/report");
  await page.waitForLoadState("networkidle");
  const { data: amina } = await admin.from("profiles").select("id").eq("email", "amina.mensah@demo.scos.app").single();
  await page.locator("section").filter({ has: page.getByRole("button", { name: /^(Write|Edit)$/ }) }).last().getByRole("button", { name: /^(Write|Edit)$/ }).click();
  const text = page.locator('.ProseMirror[contenteditable="true"]');
  await expect(text).toBeVisible();
  const { data: mine } = await admin.from("awareness_report_sections").select("id, body, version, updated_by").eq("locked_by", kwame).order("locked_at", { ascending: false }).limit(1).single();
  try {
    await page.context().setOffline(true);
    await text.click();
    await page.keyboard.type(`${mark} old copy`);
    await expect(page.getByText("That didn't go through").first()).toBeVisible({ timeout: 15_000 });
    const theirs = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `${mark} theirs` }] }] };
    await admin.from("awareness_report_sections").update({ body: theirs, version: mine!.version + 1, updated_by: amina!.id, locked_by: null, locked_at: null }).eq("id", mine!.id);
    await page.context().setOffline(false);
    await expect(page.getByText("Someone else has changed this section").first()).toBeVisible({ timeout: 20_000 });
    await expect(text).toContainText(`${mark} old copy`);
    const { data: now } = await admin.from("awareness_report_sections").select("body").eq("id", mine!.id).single();
    expect(JSON.stringify(now!.body)).toContain(`${mark} theirs`);
  } finally {
    await admin.from("awareness_report_sections").update({ body: mine!.body, version: mine!.version, updated_by: mine!.updated_by, locked_by: null, locked_at: null }).eq("id", mine!.id);
  }
});

test("people typed into a visit stay when the connection drops", async ({ browser }) => {
  const { data: visit } = await admin.from("outreach_visits").select("id").eq("committee_id", home).limit(1).single();
  const page = await persona(browser, "Kwame Boateng");
  await page.goto(`/visits/${visit!.id}`);
  await page.waitForLoadState("networkidle");
  const name = page.getByLabel("Name, person 1");
  await name.fill("Made-up Person");
  await page.getByLabel("Phone, person 1").fill("+233200000000");
  await page.context().setOffline(true);
  const form = page.locator("form").filter({ has: name });
  for (const box of await form.locator('input[type="checkbox"][required]').all()) await box.check();
  await form.locator('button[type="submit"]').click();
  await expect(page.getByText("That didn't go through").first()).toBeVisible({ timeout: 15_000 });
  await expect(name).toHaveValue("Made-up Person");
});
