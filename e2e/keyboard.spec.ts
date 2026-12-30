import { expect, test, type Browser, type Page } from "@playwright/test";

// SCOS without a mouse, without sight of the screen, and with large text. Local stack only; nothing is saved.
const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(process.env.PLAYWRIGHT_BASE_URL ?? "")), "local stack only");
test.setTimeout(150_000);

async function persona(browser: Browser, who: string, size = { width: 1280, height: 800 }): Promise<Page> {
  const page = await (await browser.newContext({ viewport: size })).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${who}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
  return page;
}
const inside = (page: Page) => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')));

test("the welcome box and the page search keep the keyboard, and give it back", async ({ browser }) => {
  const page = await persona(browser, "Amina");
  const welcome = page.getByRole("dialog", { name: /^Welcome/ });
  await expect(welcome).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    await expect.poll(() => inside(page)).toBe(true); // it passes through the edge of the box on its way round
  }
  await page.keyboard.press("Escape");
  await expect(welcome).toBeHidden();

  const search = page.getByRole("button", { name: /Go to…/ });
  await search.focus();
  await page.keyboard.press("Enter");
  const box = page.getByRole("combobox", { name: "Search pages" });
  await expect(box).toBeFocused();
  for (let i = 0; i < 14; i++) await page.keyboard.press("ArrowDown");
  const chosen = page.locator(`#${await box.getAttribute("aria-activedescendant")}`);
  await expect(chosen).toHaveAttribute("aria-selected", "true");
  await expect(chosen).toBeInViewport();
  await page.keyboard.press("Tab");
  await expect.poll(() => inside(page)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
});

test("every main button shows where the keyboard is", async ({ browser }) => {
  const page = await persona(browser, "Kwame");
  for (const [path, name] of [["/activities/new", /Save to my logbook/], ["/meetings", /Schedule a meeting/]] as const) {
    await page.goto(path);
    const control = page.getByRole("button", { name }).or(page.getByRole("link", { name })).first();
    await expect(control).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press("Tab");
    await control.focus();
    expect(await control.evaluate((e) => [getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineWidth])).toEqual(["solid", "2px"]);
  }
});

test("nothing floats over the page, and the guide opens from the bar", async ({ browser }) => {
  const page = await persona(browser, "Kwame", { width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await page.goto("/admin/activities");
  const guide = page.getByRole("button", { name: "Guide", exact: true });
  const bar = await page.locator("header").first().boundingBox();
  const at = await guide.boundingBox();
  expect(at!.y + at!.height).toBeLessThanOrEqual(bar!.y + bar!.height + 1);
  await guide.click();
  await expect(page.getByRole("dialog", { name: "Guide" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toBeFocused();
});

for (const [label, width, font] of [["large text on a phone", 390, "200%"], ["a very narrow phone", 320, "100%"]] as const) {
  test(`${label} never scrolls sideways`, async ({ browser }) => {
    const wide: string[] = [];
    for (const [who, paths] of [["Kwame", ["/dashboard", "/activities/new", "/admin/activities", "/meetings", "/meetings/calendar", "/profile"]], ["Fatima", ["/finance", "/funding/new"]]] as const) {
      const page = await persona(browser, who, { width, height: 844 });
      for (const path of paths) {
        await page.goto(path);
        await expect(page.locator("main h1")).toBeVisible({ timeout: 30_000 });
        await page.addStyleTag({ content: `html { font-size: ${font} !important; }` });
        const over = await page.evaluate(() => {
          const by = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          if (by <= 1) return null;
          const worst = [...document.querySelectorAll("main *, header *")].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(-1)[0];
          return `${by}px, ${worst?.tagName} ${String(worst?.className).slice(0, 90)} "${worst?.textContent?.slice(0, 40)}"`;
        });
        if (over) wide.push(`${who} ${path}: ${over}`);
      }
      await page.context().close();
    }
    expect(wide).toEqual([]);
  });
}
