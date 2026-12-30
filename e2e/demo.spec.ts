import { expect, test, type Page } from "@playwright/test";
import { DEMO_ROLES, USE_CASES, casesFor } from "../src/content/demo/use-cases";
import { FILMS } from "../src/content/films";

// The public demo page: every use case is there, every exercise can be finished, and nothing is ever sent.
function watchForSaves(page: Page) {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && r.method() !== "HEAD") sent.push(`${r.method()} ${r.url()}`);
  });
  return sent;
}

test("each role shows its own exercises", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("SCOS");
  for (const role of DEMO_ROLES) {
    await page.getByRole("tab", { name: role.label }).click();
    await expect(page.getByRole("tabpanel").locator('a[href^="/demo/"]')).toHaveCount(casesFor(role.key).length);
  }
});

test("roles can be chosen with the arrow keys", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("tab", { name: DEMO_ROLES[0]!.label }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: DEMO_ROLES[1]!.label })).toBeFocused();
  await expect(page.getByRole("tab", { name: DEMO_ROLES[1]!.label })).toHaveAttribute("aria-selected", "true");
});

for (const useCase of USE_CASES) {
  test(`finish "${useCase.title}" and nothing is sent`, async ({ page }) => {
    const sent = watchForSaves(page);
    await page.goto(`/demo/${useCase.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(useCase.title);
    const doIt = page.getByRole("button", { name: "Do it for me" });
    await expect(doIt).toBeVisible({ timeout: 20_000 });
    for (let i = 0; i < 8 && (await doIt.isEnabled().catch(() => false)); i++) await doIt.click({ timeout: 5_000 }).catch(() => undefined);
    await expect(page.getByRole("heading", { name: useCase.finish.title })).toBeVisible({ timeout: 10_000 });
    const next = USE_CASES[(USE_CASES.indexOf(useCase) + 1) % USE_CASES.length]!;
    await expect(page.getByRole("main").getByRole("link", { name: next.title })).toHaveAttribute("href", `/demo/${next.slug}`);
    expect(sent).toEqual([]);
  });
}

test("by keyboard alone: log hours, then the chair finds that same log", async ({ page }) => {
  const sent = watchForSaves(page);
  const reach = async (name: RegExp) => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const on = await page.evaluate(() => {
        const e = document.activeElement as HTMLInputElement | null;
        return (e?.labels?.[0]?.innerText || e?.getAttribute("aria-label") || e?.innerText || "").trim();
      });
      if (name.test(on)) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await page.goto("/demo/log-your-hours");
  await expect(page.getByText("Step 1 of 5")).toBeVisible({ timeout: 20_000 });
  await reach(/^In a few words/);
  await page.keyboard.type("Beach clean with the youth");
  await reach(/^1 hour$/);
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Step 3 of 5")).toBeVisible();
  await reach(/photo/i);
  await page.keyboard.press("Enter");
  await reach(/agreed/i);
  await page.keyboard.press("Space");
  await reach(/^Save/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Again" })).toBeVisible();

  await page.goto("/demo/send-logs-to-iou");
  await expect(page.getByText("Beach clean with the youth")).toBeVisible({ timeout: 20_000 });
  await page.goto("/demo");
  await expect(page.getByText("Tried", { exact: true })).toHaveCount(1);
  expect(sent).toEqual([]);
});

test("going back a step undoes it", async ({ page }) => {
  await page.goto("/demo/log-your-hours");
  await page.getByRole("button", { name: "Do it for me" }).click({ timeout: 20_000 });
  await expect(page.getByText("Step 2 of 5")).toBeVisible();
  await page.getByRole("button", { name: "Back a step" }).click();
  await expect(page.getByText("Step 1 of 5")).toBeVisible();
  await expect(page.getByLabel("In a few words")).toHaveValue("");
});

test("every video, its picture and its captions are there", async ({ request }) => {
  test.skip(!FILMS.length, "no videos recorded yet");
  for (const f of FILMS)
    for (const [ext, type] of [["mp4", "video/mp4"], ["jpg", "image/jpeg"], ["vtt", "text/vtt"]] as const) {
      const r = await request.get(`/films/${f.slug}.${ext}`);
      expect(r.status(), `${f.slug}.${ext}`).toBe(200);
      expect(r.headers()["content-type"]).toContain(type);
    }
});

test("a shared exercise link has its own picture", async ({ request, page }) => {
  await page.goto("/demo/check-in");
  const src = await page.locator('meta[property="og:image"]').getAttribute("content");
  const r = await request.get(new URL(src!).pathname);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("image/png");
});
