import { createServer, type Server } from "node:http";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// Inviting people from the Members page, all the way to their first sign-in with the role that was waiting.
// Local stack only, and email goes to a pretend inbox in this file: start the site with RESEND_BASE_URL=http://127.0.0.1:3999.
const isLocal = (u = "") => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(URL_) && isLocal(process.env.PLAYWRIGHT_BASE_URL) && isLocal(process.env.RESEND_BASE_URL) && KEY), "local stack with a pretend inbox only");
test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
const people = [1, 2].map((n) => ({ name: `Invitee ${n} ${stamp}`, email: `e2e.invite${n}.${stamp}@example.org` }));
const admin = createClient(URL_ || "http://localhost", KEY || "none", { auth: { persistSession: false } });
const inbox: { to: string; subject: string; text: string }[] = [];
let broken = false;
let server: Server;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (broken) return void res.writeHead(422).end(JSON.stringify({ name: "validation_error", statusCode: 422, message: "Not today" }));
      const mail = [JSON.parse(body)].flat();
      inbox.push(...mail);
      res.end(JSON.stringify({ data: mail.map((_, i) => ({ id: `${i}` })) }));
    });
  });
  await new Promise<void>((done) => server.listen(Number(new URL(process.env.RESEND_BASE_URL!).port), "127.0.0.1", done));
});
test.afterAll(async () => {
  await admin.from("committee_roster").delete().like("full_name", `%${stamp}%`);
  const { data } = await admin.from("profiles").select("id").like("email", `%${stamp}%`);
  for (const p of data ?? []) await admin.auth.admin.deleteUser(p.id);
  await new Promise((done) => server.close(done));
});

async function persona(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}
const rowOf = (page: Page, name: string) => page.locator("#roster li").filter({ hasText: name });

test("the chair lists two people and emails them both at once", async ({ browser }) => {
  const page = await persona(browser, "Kwame");
  await page.goto("/admin/members");
  const add = page.locator("#invite");
  for (const [i, p] of people.entries()) {
    await add.getByLabel("Name").fill(p.name);
    await add.getByLabel("Google email (optional)").fill(p.email);
    await add.getByLabel("Position").selectOption(i ? "none" : "treasurer");
    await add.getByRole("button", { name: "Add to the list" }).click();
    await expect(rowOf(page, p.name)).toContainText("Not invited yet");
  }
  await page.getByRole("button", { name: /^Email \d+ invitations?$/ }).click();
  for (const p of people) await expect(rowOf(page, p.name)).toContainText("Invited ");
  const mail = inbox.filter((m) => m.to.includes(stamp));
  expect(mail.map((m) => m.to).sort()).toEqual(people.map((p) => p.email));
  const first = mail.find((m) => m.to === people[0]!.email)!;
  expect(first.subject).toContain("Accra");
  for (const part of [people[0]!.name, "as Treasurer", "/login", `Choose this address: ${people[0]!.email}`]) expect(first.text).toContain(part);
  await expect(page.getByRole("button", { name: /^Email \d+ invitations?$/ })).toHaveCount(0);

  await rowOf(page, people[0]!.name).locator("summary").click();
  await rowOf(page, people[0]!.name).getByRole("button", { name: /Send the invitation again/ }).click();
  await expect(page.getByText(/invited in the last day/)).toBeVisible();
  expect(inbox.filter((m) => m.to === people[0]!.email)).toHaveLength(1);
});

test("a failed email says so, and does not count as invited", async ({ browser }) => {
  await admin.from("committee_roster").update({ emailed_at: null }).eq("email", people[1]!.email);
  const page = await persona(browser, "Kwame");
  await page.goto("/admin/members");
  broken = true;
  const row = rowOf(page, people[1]!.name);
  await row.locator("summary").click();
  await row.getByRole("button", { name: /Email an invitation to/ }).click();
  await expect(page.getByText(/couldn't be sent, so nobody was invited/)).toBeVisible({ timeout: 20_000 });
  await expect(row).toContainText("Not invited yet");
  broken = false;
});

test("someone invited joins with the role that was waiting", async () => {
  const made = await admin.auth.admin.createUser({ email: people[0]!.email, email_confirm: true, password: `T-${crypto.randomUUID()}` });
  const { data } = await admin.from("profiles").select("full_name, membership_status, role, position").eq("id", made.data.user!.id).single();
  expect(data).toEqual({ full_name: people[0]!.name, membership_status: "active", role: "member", position: "treasurer" });
});

test("an SC Officer invites the first chair of a committee nobody has joined", async ({ browser }) => {
  const chair = { name: `First chair ${stamp}`, email: `e2e.chair.${stamp}@example.org` };
  const { data: made } = await admin.from("committees").insert({ name: `Testville Student Committee ${stamp}`, slug: `testville-${stamp}`, city: "Testville", country: "Ghana", country_code: "GH", is_active: true, location: "Testville", chair_name: "", secretary_name: "", semester_start: "2026-09-01", semester_end: "2027-01-31" }).select("id").single();
  try {
    const page = await persona(browser, "Sister Noor");
    await page.goto("/officer/committees");
    await page.locator("#not-started").getByRole("link", { name: new RegExp(stamp) }).click();
    await expect(page.getByText("Nobody has joined this committee on SCOS yet.")).toBeVisible();
    const list = page.locator("#roster");
    await list.getByText("Add someone", { exact: true }).click();
    await list.getByLabel("Name").fill(chair.name);
    await list.getByLabel("Google email (optional)").fill(chair.email);
    await list.getByLabel("Role").selectOption("chair");
    await list.getByRole("button", { name: "Add to the list" }).click();
    await expect(rowOf(page, chair.name)).toContainText("Not invited yet");
    await list.getByRole("button", { name: "Email 1 invitation" }).click();
    await expect(rowOf(page, chair.name)).toContainText("Invited ");
    expect(inbox.find((m) => m.to === chair.email)?.text).toContain("as Chair");
  } finally {
    await admin.from("committees").delete().eq("id", made!.id);
  }
});

test("a member has no way in", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  await page.goto("/admin/members");
  await page.waitForURL((url) => url.pathname !== "/admin/members");
  await expect(page.locator("#roster")).toHaveCount(0);
});
