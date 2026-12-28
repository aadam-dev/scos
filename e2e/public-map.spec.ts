import { expect, test } from "@playwright/test";

/**
 * UC-P-01 / UC-P-02 / UC-P-03 — the Palestine guarantee.
 * Palestine must be visible on the public committees page whether the WebGL
 * map renders, the fallback SVG renders, or only the page copy is present.
 */
test.describe("public committees map", () => {
  test("UC-P-01: /committees loads and Palestine is visible", async ({ page }) => {
    const response = await page.goto("/committees");
    expect(response?.status()).toBe(200);

    await expect(
      page.getByRole("heading", { name: /Student Committees on the map/i }),
    ).toBeVisible();

    // Page copy + committee card guarantee this even before the map paints.
    await expect(page.getByText(/Palestine/i).first()).toBeVisible();
  });

  test("UC-P-01: Palestine committee card is listed (Ramallah)", async ({ page }) => {
    await page.goto("/committees");
    await expect(page.getByText(/Ramallah/i).first()).toBeVisible();
  });

  test("UC-P-02: Palestine committee detail page loads", async ({ page }) => {
    const response = await page.goto("/committees/ramallah-sc");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: /Student Committee/ })).toBeVisible();
    await expect(page.getByRole("main").getByText("Palestine").first()).toBeVisible();
  });

  test("UC-P-03: Palestine stays visible when WebGL is unavailable", async ({ browser }) => {
    // Launch a context whose pages cannot create WebGL contexts.
    const context = await browser.newContext();
    await context.addInitScript(() => {
      const proto = HTMLCanvasElement.prototype as unknown as {
        getContext: (this: HTMLCanvasElement, type: string, ...args: unknown[]) => unknown;
      };
      const original = proto.getContext;
      proto.getContext = function (this: HTMLCanvasElement, type, ...args) {
        if (/webgl/i.test(type)) return null;
        return original.call(this, type, ...args);
      };
    });
    const page = await context.newPage();
    await page.goto("/committees");
    await expect(page.getByText(/Palestine/i).first()).toBeVisible();
    await context.close();
  });
});
