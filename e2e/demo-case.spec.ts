import { expect, test } from "@playwright/test";
import { FLOW, FOR_YOU, JOURNEY, PROBLEMS, QUESTIONS, SECTIONS } from "../src/content/demo/case";
import { FILMS, OVERVIEW } from "../src/content/films";

// The page has to make its case to someone who has never heard of SCOS, so: is it all there, and can they find it?
test("says what SCOS is, then why, before any exercise", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByText("The Student Committee Operating System (SCOS)").first()).toBeVisible();
  const tops = await page.evaluate((ids) => ids.map((id) => document.getElementById(id)!.getBoundingClientRect().top), ["film", ...SECTIONS.map((s) => s.id)]);
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  for (const p of PROBLEMS) await expect(page.locator("#why").getByText(p.what, { exact: true })).toBeVisible();
  await expect(page.getByText("No committee uses it yet.").first()).toBeVisible();
  for (const [q] of QUESTIONS) await expect(page.locator("#questions summary").filter({ hasText: q })).toBeVisible();
});

test("the bar follows you, and each name goes to its part", async ({ page }) => {
  await page.goto("/demo");
  const bar = page.getByRole("navigation", { name: "On this page" });
  for (const s of SECTIONS) {
    await bar.getByRole("link", { name: s.label, exact: true }).click();
    await expect(bar.locator("[aria-current]")).toHaveText(s.label);
    const title = page.locator(`#${s.id} h2`).first();
    await expect(title).toBeInViewport();
    expect((await title.boundingBox())!.y, `${s.label} is not hidden under the bars`).toBeGreaterThan(110);
  }
});

test("shows how one activity travels, today and with SCOS", async ({ page }) => {
  await page.goto("/demo");
  const card = page.locator("figure").filter({ hasText: "One school visit" });
  await expect(card.getByText(FLOW[0]!.today)).toBeVisible();
  await card.getByRole("button", { name: "With SCOS" }).click();
  for (const f of FLOW) await expect(card.getByText(f.scos)).toBeVisible();
  await expect(card.getByText(FLOW[0]!.today)).toHaveCount(0);
});

test("walks through one activity to the end", async ({ page }) => {
  await page.goto("/demo");
  const how = page.locator("#how");
  for (const [i, s] of JOURNEY.entries()) {
    await expect(how.getByRole("heading", { level: 3, name: s.name })).toBeVisible();
    if (i < JOURNEY.length - 1) await how.getByRole("button", { name: "Next" }).click();
  }
  await how.getByRole("button", { name: "From the start" }).click();
  await expect(how.getByRole("heading", { level: 3, name: JOURNEY[0]!.name })).toBeVisible();
});

test("each person's picture loads, and their button opens their first exercise", async ({ page, request }) => {
  await page.goto("/demo");
  for (const r of FOR_YOU) {
    const part = page.locator("#for-you article").filter({ has: page.getByRole("heading", { name: r.title }) });
    const img = part.getByRole("img");
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((n: HTMLImageElement) => n.naturalWidth)).toBeGreaterThan(300);
    const href = await part.getByRole("link", { name: r.go }).getAttribute("href");
    expect(href).toBe(`/demo/${r.first}`);
    expect((await request.get(href!)).status()).toBe(200);
  }
});

test("a part of the video can be opened, and all of it can be read", async ({ page }) => {
  const film = FILMS.find((f) => f.slug === OVERVIEW)!;
  await page.goto("/demo");
  const fig = page.locator("#film");
  await expect(fig.locator("video")).toHaveJSProperty("paused", true);
  const part = film.chapters![3]!;
  await fig.getByRole("button", { name: part.title }).click();
  await expect(fig.getByRole("button", { name: part.title })).toHaveAttribute("aria-current", "true");
  await fig.getByText("Read it instead").click();
  for (const c of film.cues) await expect(fig.getByText(c.text, { exact: true })).toBeVisible();
});

test("exercises start with the officer, and come back to the role you were in", async ({ page }) => {
  await page.goto("/demo");
  const list = page.locator("#try");
  await expect(list.getByRole("tab", { name: "SC Officer" })).toHaveAttribute("aria-selected", "true");
  await expect(list.getByRole("tabpanel").getByText("Start here")).toHaveCount(1);
  await page.goto("/demo/call-in-time");
  await expect(page.getByRole("button", { name: "Do it for me" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "All exercises" }).click();
  await expect(list.getByRole("tab", { name: "Chair or secretary" })).toHaveAttribute("aria-selected", "true");
});

test("fits a phone, with no sideways scrolling, and with large text", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto("/demo");
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await over()).toBeLessThanOrEqual(0);
  await page.addStyleTag({ content: "html{font-size:150%!important}" });
  expect(await over()).toBeLessThanOrEqual(0);
});

test("no public page says a committee already uses SCOS, or tells the old story", async ({ request }) => {
  for (const url of ["/", "/demo", "/about", "/terms", "/journal", "/outreach", "/internships", "/impact", "/features", "/help", "/contact", "/roles"]) {
    const r = await request.get(url);
    expect(r.status(), url).toBe(200);
    expect(await r.text(), url).not.toMatch(/began with IOU|Accra SC uses|Started in Accra|Why Accra SC|committees on SCOS today|built (by|for) Accra/i);
  }
});
