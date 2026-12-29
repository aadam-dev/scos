import { expect, test, type Browser, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Judging from set-up to published results, with a judge who has no account.
// Local stack only: it makes an Awareness Month of its own and removes it again.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? "";
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(SUPABASE_URL) && isLocal(BASE_URL) && SERVICE_KEY), "local stack only");
test.describe.configure({ mode: "serial" });

const title = `E2E judging ${Date.now()}`;
const CRITERIA = ["Activities", "Reach and impact", "Teamwork", "Evidence", "Report and lessons"];
let admin: SupabaseClient;
let cycle = "";
let accra = { id: "", report: "" };
let lagos = { id: "", report: "" };
let draft = { id: "", report: "" };
let link = "";
const photos = { shown: "", noConsent: "", notAccepted: "" };

async function persona(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}
const path = (url: string) => new URL(url).pathname;

/** Score every criterion the same, and wait until the server has it all. */
async function scoreAll(page: Page, value: number) {
  const opener = page.getByRole("button", { name: "Score", exact: true });
  if (await opener.isVisible()) await opener.click();
  for (const c of CRITERIA) await page.getByRole("group", { name: new RegExp(`^${c}`) }).getByRole("radio", { name: new RegExp(`^${value}:`) }).check({ force: true });
  await expect(page.getByText("All saved")).toBeVisible({ timeout: 20_000 });
}

test.beforeAll(async () => {
  admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  // Older than the demo's own, so members keep working on theirs while this runs.
  const made = await admin.from("awareness_cycles").insert({ title, starts_on: "2020-01-01", ends_on: "2020-01-31", created_at: "2020-01-01T00:00:00Z" }).select("id").single();
  cycle = made.data!.id;
  const { data: committees } = await admin.from("committees").select("id, name").in("name", ["Accra Student Committee", "Lagos Student Committee", "Cairo Student Committee"]);
  const make = async (name: string, status: string) => {
    const committee = committees!.find((c) => c.name.startsWith(name))!;
    const { data, error } = await admin.from("awareness_reports").insert({ cycle_id: cycle, committee_id: committee.id, status }).select("id").single();
    if (error) throw new Error(error.message);
    return { id: committee.id as string, report: data.id as string };
  };
  accra = await make("Accra", "accepted");
  lagos = await make("Lagos", "accepted");
  draft = await make("Cairo", "draft");
  // Photos that reuse a stored demo picture: one fine to show, one of people who have not agreed, one of a report not accepted.
  const { data: source } = await admin.from("documents").select("*").like("mime", "image/%").is("deleted_at", null).limit(1).single();
  const photo = async (committee: string, people: boolean) => {
    const entry = await admin.from("awareness_entries").insert({ cycle_id: cycle, committee_id: committee, kind: "team_activity", title: "Open evening", happened_on: "2020-01-10", status: "included", author_id: source!.owner_id }).select("id").single();
    if (entry.error) throw new Error(entry.error.message);
    const copy: Record<string, unknown> = { ...source, committee_id: committee, entity_type: "awareness_entry", entity_id: entry.data.id, shows_people: people, consent_confirmed: false };
    delete copy.id;
    const doc = await admin.from("documents").insert(copy).select("id").single();
    if (doc.error) throw new Error(doc.error.message);
    return doc.data.id as string;
  };
  photos.shown = await photo(accra.id, false);
  photos.noConsent = await photo(accra.id, true);
  photos.notAccepted = await photo(draft.id, false);
});
test.afterAll(async () => {
  await admin.from("documents").delete().in("id", Object.values(photos).filter(Boolean));
  if (cycle) await admin.from("awareness_cycles").delete().eq("id", cycle);
  await admin.from("notifications").delete().like("title", `%${title}%`);
});

test("an officer sets up judging, and a judge scores through a link without an account", async ({ browser }) => {
  test.setTimeout(120_000);
  const officer = await persona(browser, "Sister Noor");
  await officer.goto(`/officer/awareness/judging?cycle=${cycle}`);
  await officer.getByRole("button", { name: "Set up judging" }).click();
  await expect(officer.getByText(/Still needed: a judge, the last day to score/)).toBeVisible({ timeout: 15_000 });

  await officer.getByLabel("Judge's name").fill("E2E Halima");
  await officer.getByRole("button", { name: "Add and get link" }).click();
  link = path(await officer.getByLabel("E2E Halima's link").inputValue());
  expect(link).toMatch(/^\/judge\/[\w-]{43}$/);
  await officer.getByLabel("Last day to score").fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
  await officer.getByRole("button", { name: "Save", exact: true }).click();
  await expect(officer.getByRole("button", { name: "Open judging" })).toBeVisible({ timeout: 15_000 });

  // The link is real but shut until judging opens.
  const judge = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await judge.goto(link);
  await expect(judge.getByRole("heading", { level: 1, name: "Welcome, E2E Halima" })).toBeVisible();
  await expect(judge.getByText("hasn't opened yet")).toBeVisible();
  await officer.getByRole("button", { name: "Open judging" }).click();
  await expect(officer.getByRole("button", { name: /Close judging/ })).toBeVisible({ timeout: 15_000 });

  await judge.reload();
  await expect(judge.getByText("0 of 2 scored")).toBeVisible();
  await expect(judge.getByRole("link", { name: /Cairo/ })).toHaveCount(0);
  await judge.getByRole("link", { name: /^Accra Student Committee/ }).click();
  await expect(judge.getByRole("heading", { level: 1, name: "Accra Student Committee" })).toBeVisible();
  // The photo in the report really loads for someone with no account.
  const picture = judge.locator(`img[src*="${photos.shown}"]`);
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await scoreAll(judge, 4);
  await judge.getByLabel(/Comment for the committee/).fill("Well planned evening.");
  await judge.getByLabel(/Comment for the committee/).blur();
  await expect.poll(async () => (await admin.from("awareness_scores").select("comment, complete").eq("report_id", accra.report)).data).toEqual([{ comment: "Well planned evening.", complete: true }]);
  await judge.getByRole("link", { name: "Next report" }).click();
  await expect(judge.getByRole("heading", { level: 1, name: "Lagos Student Committee" })).toBeVisible();
  await scoreAll(judge, 3);
  await judge.getByRole("link", { name: "Back to all reports" }).click();
  await expect(judge.getByText("2 of 2 scored")).toBeVisible();
  await expect(judge.getByText("20 / 30").or(judge.getByText("24 / 30")).first()).toBeVisible();

  // The officer sees that it is done, not what was given.
  await officer.reload();
  await expect(officer.getByText("2 of 2 scored")).toBeVisible();
  await expect(officer.getByText("Ranking", { exact: true })).toHaveCount(0);
});

test("a comment written with no connection is kept, and saved when the connection is back", async ({ browser }) => {
  const context = await browser.newContext();
  const judge = await context.newPage();
  await judge.goto(`${link}/${accra.report}`);
  const opener = judge.getByRole("button", { name: "Score", exact: true });
  if (await opener.isVisible()) await opener.click();
  const words = "Written on the bus, with no signal.";
  const kept = async () => (await admin.from("awareness_scores").select("comment").eq("report_id", accra.report)).data?.map((x) => x.comment);
  await context.setOffline(true);
  await judge.getByLabel(/Comment for the committee/).fill(words);
  await judge.getByLabel(/Comment for the committee/).blur();
  await expect(judge.getByText(/No connection/)).toBeVisible();
  expect(await kept()).not.toContain(words);
  await context.setOffline(false);
  await expect(judge.getByText("All saved")).toBeVisible({ timeout: 20_000 });
  expect(await kept()).toContain(words);
  // Back to what the later tests expect.
  await admin.from("awareness_scores").update({ comment: "Well planned evening." }).eq("report_id", accra.report);
  await context.close();
});

test("a link opens nothing but its own Awareness Month", async ({ request }) => {
  const stranger = await request.get(`/judge/${"A".repeat(43)}`);
  expect(await stranger.text()).toContain("This link doesn&#x27;t work");
  const photo = async (id: string, from = link) => (await request.get(`/api${from}/photos/${id}`)).status();
  expect(await photo(photos.shown)).toBe(200);
  expect(await photo(photos.shown, `/judge/${"A".repeat(43)}`)).toBe(404);
  expect(await photo(photos.noConsent)).toBe(404);
  expect(await photo(photos.notAccepted)).toBe(404);
  const { data: elsewhere } = await admin.from("documents").select("id").neq("entity_type", "awareness_entry").like("mime", "image/%").is("deleted_at", null).limit(1).single();
  expect(await photo(elsewhere!.id)).toBe(404);
  // A report that was never accepted sends the judge back to the list.
  const hidden = await request.get(`${link}/${draft.report}`);
  expect(path(hidden.url())).toBe(link);
  // An officer's address is no use to anyone else.
  const { data: noor } = await admin.from("awareness_judges").select("id").not("profile_id", "is", null).limit(1).single();
  expect(await (await request.get(`/judge/${noor!.id}`)).text()).toContain("This link doesn&#x27;t work");
});

test("the panel agrees the ranking, publishes it, and each committee sees only its own scores", async ({ browser }) => {
  test.setTimeout(120_000);
  const officer = await persona(browser, "Sister Noor");
  await officer.goto(`/officer/awareness/judging?cycle=${cycle}`);
  await officer.getByLabel("Top places").fill("1");
  await officer.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await admin.from("awareness_judging").select("winners").eq("cycle_id", cycle).single()).data?.winners).toBe(1);
  await officer.getByRole("button", { name: /Close judging/ }).click();
  await expect(officer.getByRole("heading", { name: "Ranking" })).toBeVisible({ timeout: 15_000 });

  const second = officer.locator(`#report-${lagos.report.slice(0, 8)}`);
  await second.locator("summary").first().click();
  // A score changes only with a reason, and the reason shows.
  await second.getByLabel("New score").selectOption("5");
  await second.getByLabel("Why it is changing").fill("The market stall was missed");
  await second.getByRole("button", { name: "Change the score" }).click();
  await expect(second.getByText(/went from 3 to 5: The market stall was missed/)).toBeVisible({ timeout: 15_000 });
  await second.getByLabel("Honourable mention for").fill("Best use of a small budget");
  await second.getByRole("button", { name: "Give a mention" }).click();
  await expect(second.getByText("Honourable mention", { exact: true })).toBeVisible({ timeout: 15_000 });
  await officer.getByRole("button", { name: "Publish the results" }).click();
  await expect(officer.getByText(/^Published on/)).toBeVisible({ timeout: 20_000 });

  const chair = await persona(browser, "Kwame Boateng");
  await chair.goto(`/awareness/results?cycle=${cycle}`);
  await expect(chair.getByText("Well planned evening.")).toBeVisible();
  await expect(chair.getByText("Best use of a small budget")).toBeVisible();
  await expect(chair.getByText("Place 1 of the top 1.")).toBeVisible();
  await expect(chair.getByText("E2E Halima")).toHaveCount(0);
  await chair.goto(`/officer/awareness/judging?cycle=${cycle}`);
  await expect(chair.getByText("SC officers run the judging")).toBeVisible();

  const judge = await (await browser.newContext()).newPage();
  await judge.goto(link);
  await expect(judge.getByRole("heading", { name: "Judging has closed" })).toBeVisible();

  const { data: log } = await admin.from("audit_log").select("action").eq("entity_type", "awareness_judging").contains("meta", { title });
  const actions = (log ?? []).map((l) => l.action);
  for (const a of ["judging.judge_added", "judging.opened", "judging.scored", "judging.closed", "judging.score_changed", "judging.honour", "judging.published"]) expect(actions).toContain(a);
});
