import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// What IOU's orientation document asks for: requests to the officers, All Rep
// meetings, prizes and member rewards. Local stack only; it removes what it makes.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.setTimeout(150_000);

const stamp = Date.now();
let admin: SupabaseClient;
let cycle = "";
const contact = `e2e.${stamp}@demo.scos.app`;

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
  await admin.from("officer_requests").delete().like("title", `%${stamp}%`);
  await admin.from("rep_meetings").delete().like("title", `%${stamp}%`);
  await admin.from("committee_contacts").delete().eq("email", contact);
  if (cycle) await admin.from("awareness_cycles").delete().eq("id", cycle);
  await admin.from("notifications").delete().like("title", `%${stamp}%`);
});

test("a chair asks for a speaker and an officer answers", async ({ browser }) => {
  const title = `E2E speaker ${stamp}`;
  const chair = await persona(browser, "Kwame");
  await chair.goto("/requests");
  await chair.getByRole("radio", { name: "Approve a speaker" }).check();
  await chair.getByLabel("In a few words").fill(title);
  await chair.getByLabel("Details").fill("A lecturer who would speak about studying while working.");
  await chair.getByRole("button", { name: "Send to the SC Officers" }).click();
  await expect(chair.getByText(title).first()).toBeVisible({ timeout: 20_000 });

  const member = await persona(browser, "Amina");
  await member.goto("/requests");
  await expect(member.getByRole("radio", { name: "A student's issue" })).toBeVisible();
  await expect(member.getByRole("radio", { name: "Funding" })).toHaveCount(0);
  await expect(member.getByText(title)).toHaveCount(0);

  const officer = await persona(browser, "Sister Noor");
  await officer.goto("/officer/requests");
  const row = officer.getByRole("listitem").filter({ hasText: title });
  await row.getByLabel("Your reply").fill("Approved for one session.");
  await row.getByRole("button", { name: "Approve" }).click();
  await expect(officer.getByRole("listitem").filter({ hasText: title })).toHaveCount(0, { timeout: 20_000 });

  await chair.reload();
  await expect(chair.getByText("Approved for one session.")).toBeVisible();
});

test("an officer runs an All Rep meeting and a member checks in with the code", async ({ browser }) => {
  const title = `E2E All Rep ${stamp}`;
  const officer = await persona(browser, "Sister Noor");
  await officer.goto("/officer/all-rep");
  await officer.getByLabel("Name").fill(title);
  await officer.getByLabel("Day").fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  await officer.getByLabel("Time (GMT)").fill("14:00");
  await officer.getByRole("button", { name: "Plan the meeting" }).click();
  const row = officer.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Open check-in" }).click();
  await expect(row.getByText("Show this on the screen")).toBeVisible({ timeout: 20_000 });
  const { data: m } = await admin.from("rep_meetings").select("id, rep_meeting_codes(code)").eq("title", title).single();
  const codes = m!.rep_meeting_codes as unknown as { code: string } | { code: string }[];
  const code = Array.isArray(codes) ? codes[0]!.code : codes.code;
  const shown = code.replace(/(.{4})/, "$1 ");
  await expect(row.getByText(shown)).toBeVisible();

  const member = await persona(browser, "Amina");
  await member.goto("/meetings/all-rep");
  const mine = member.getByRole("listitem").filter({ hasText: title });
  await mine.getByLabel("Code on the screen").fill("WRONG1");
  await mine.getByRole("button", { name: "Check in" }).click();
  await expect(mine.getByText("That is not the code.")).toBeVisible({ timeout: 20_000 });
  await mine.getByLabel("Code on the screen").fill(shown.toLowerCase());
  await mine.getByRole("button", { name: "Check in" }).click();
  await expect(mine.getByText("You're checked in")).toBeVisible({ timeout: 20_000 });
});

test("published results give each place its prizes, and people pick their own", async ({ browser }) => {
  const made = await admin.from("awareness_cycles").insert({ title: `E2E prizes ${stamp}`, starts_on: "2020-02-01", ends_on: "2020-02-28", created_at: "2020-02-01T00:00:00Z" }).select("id").single();
  cycle = made.data!.id;
  const { data: accra } = await admin.from("committees").select("id").eq("name", "Accra Student Committee").single();
  const report = await admin.from("awareness_reports").insert({ cycle_id: cycle, committee_id: accra!.id, status: "accepted" }).select("id").single();
  const officer = await persona(browser, "Sister Noor");
  const judging = `/officer/awareness/judging?cycle=${cycle}`;
  await officer.goto(judging);
  await officer.getByRole("button", { name: "Set up judging" }).click();
  await expect(officer.getByText("A free semester").first()).toBeVisible({ timeout: 20_000 });
  // Scoring itself is covered in judging.spec. Here one judge's scores are put in place, and an officer publishes.
  const { data: j } = await admin.from("awareness_judging").select("id, criteria").eq("cycle_id", cycle).single();
  const judge = await admin.from("awareness_judges").insert({ judging_id: j!.id, name: "E2E judge", link_hash: `${stamp}`.padStart(64, "0") }).select("id").single();
  const scores = Object.fromEntries((j!.criteria as { key: string }[]).map((c) => [c.key, 4]));
  const put = await admin.from("awareness_scores").insert({ judging_id: j!.id, judge_id: judge.data!.id, report_id: report.data!.id, scores, complete: true });
  expect(put.error).toBeNull();
  await admin.from("awareness_judging").update({ status: "review", closes_at: new Date().toISOString(), opened_at: new Date().toISOString(), closed_at: new Date().toISOString() }).eq("id", j!.id);
  await officer.goto(judging);
  await officer.getByRole("button", { name: /^Publish/ }).first().click();
  const sure = officer.getByRole("dialog").getByRole("button", { name: /Publish/ });
  if (await sure.isVisible({ timeout: 4000 }).catch(() => false)) await sure.click();
  await expect.poll(async () => (await admin.from("prize_awards").select("part").eq("judging_id", j!.id)).data?.length, { timeout: 30_000 }).toBe(5);

  const chair = await persona(browser, "Kwame");
  await chair.goto(`/awareness/results?cycle=${cycle}`);
  await chair.getByRole("radio", { name: "A free semester" }).check();
  await chair.getByRole("button", { name: "Choose this prize" }).click();
  await expect(chair.getByRole("button", { name: "Change my choice" })).toBeVisible({ timeout: 20_000 });
  await chair.getByLabel("Who gets this prize, active member 1").selectOption({ label: "Amina Mensah" });
  await chair.getByRole("listitem").filter({ hasText: "Active member 1" }).getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await admin.from("prize_awards").select("person_name").eq("judging_id", j!.id).eq("part", "member").eq("slot", 1)).data?.[0]?.person_name, { timeout: 20_000 }).toBe("Amina Mensah");

  const member = await persona(browser, "Amina");
  await member.goto(`/awareness/results?cycle=${cycle}`);
  await member.getByRole("radio", { name: "50% off one semester" }).check();
  await member.getByRole("button", { name: "Choose this prize" }).click();
  await expect(member.getByRole("button", { name: "Change my choice" })).toBeVisible({ timeout: 20_000 });
  // Only their own prize. The chair's and the others' are not shown.
  await expect(member.getByText("Kwame Boateng")).toHaveCount(0);
});

test("only officers can read who to contact", async ({ browser }) => {
  const { data: accra } = await admin.from("committees").select("id").eq("name", "Accra Student Committee").single();
  await admin.from("committee_contacts").insert({ committee_id: accra!.id, full_name: "E2E Contact", title: "Committee Chairperson", email: contact });
  const officer = await persona(browser, "Sister Noor");
  await officer.goto("/officer/committees");
  await officer.getByText(/^Show \d+ contact/).click();
  await expect(officer.getByRole("link", { name: contact })).toBeVisible();
  for (const who of ["Kwame", "Amina"]) {
    const page = await persona(browser, who);
    await page.goto("/officer/committees");
    await expect(page.getByText(contact)).toHaveCount(0);
  }
  const visitor = await (await browser.newContext()).newPage();
  for (const url of ["/committees", "/committees/accra-sc"]) {
    await visitor.goto(url);
    expect(await visitor.content()).not.toContain(contact);
  }
});

test("rewards show what is done and what is left", async ({ browser }) => {
  const member = await persona(browser, "Amina");
  await member.goto("/rewards");
  await expect(member.getByText("Both All Rep meetings").first()).toBeVisible();
  await expect(member.getByText("36 hours reviewed by IOU, for Office 365 only")).toBeVisible();
  const chair = await persona(browser, "Kwame");
  await chair.goto("/admin/rewards");
  await expect(chair.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(chair.getByText("Amina Mensah").first()).toBeVisible();
});

test("a new officer is shown an officer's work, and a member a member's", async ({ browser }) => {
  const officer = await persona(browser, "Sister Noor");
  const { data: before } = await admin.from("profiles").select("*").eq("platform_role", "officer").like("email", "%@demo.scos.app").single();
  try {
    await admin.from("profiles").update({ orientation_completed_at: null, details_confirmed_at: null }).eq("id", before!.id);
    await officer.goto("/officer");
    await officer.waitForURL("**/orientation");
    await expect(officer.getByRole("heading", { level: 1, name: "How you look after the committees" })).toBeVisible();
    await expect(officer.getByText("Aim for 60% attendance")).toHaveCount(0);
    await officer.getByLabel("I have read this and I agree.").check();
    await officer.getByRole("button", { name: "Finish orientation" }).click();
    await officer.waitForURL("**/onboarding**");
    await expect(officer.getByLabel("When you became an officer")).toBeVisible();
    await expect(officer.getByLabel("What you study")).toHaveCount(0);
    await officer.getByRole("button", { name: "Save and continue" }).click();
    await officer.waitForURL((u) => !u.pathname.startsWith("/onboarding"));
    await officer.goto("/orientation");
    await officer.getByRole("link", { name: "Go to the officer desk" }).click();
    await officer.waitForURL("**/officer");
  } finally {
    await admin
      .from("profiles")
      .update({
        orientation_completed_at: before!.orientation_completed_at,
        details_confirmed_at: before!.details_confirmed_at,
        joined_date: before!.joined_date,
        full_name: before!.full_name,
        bio: before!.bio,
        phone: before!.phone,
        location: before!.location,
        program_type: before!.program_type,
        target_hours: before!.target_hours,
        preferred_positions: before!.preferred_positions,
      })
      .eq("id", before!.id);
  }
  await officer.setViewportSize({ width: 390, height: 844 });
  await expect(officer.getByRole("navigation", { name: "Apps" }).getByRole("link", { name: /^Officer/ })).toBeVisible();
  const member = await persona(browser, "Amina");
  await member.goto("/orientation");
  await expect(member.getByRole("heading", { level: 1, name: "How the committee works" })).toBeVisible();
});
