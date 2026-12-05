import { expect, test } from "@playwright/test";

/** UC-P-05, UC-P-06, UC-P-08, UC-P-09, UC-P-12 — public routes respond, protected ones redirect. */
const PUBLIC_ROUTES = ["/", "/roles", "/webinars", "/demo"];

test.describe("public smoke", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`GET ${route} returns 200`, async ({ page }) => {
      const response = await page.goto(route);
      expect(response, `no response for ${route}`).not.toBeNull();
      expect(response!.status()).toBe(200);
      await expect(page.locator("body")).toBeVisible();
    });
  }

  test("/demo lists the chapters", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/SCOS/i);
    await expect(page.getByRole("navigation", { name: /Demo chapters/i })).toBeVisible();
  });

  test("anonymous /dashboard redirects to /login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("anonymous /officer redirects to /login", async ({ page }) => {
    await page.goto("/officer");
    await expect(page).toHaveURL(/\/login/);
  });

  test("web manifest is served", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.name).toBeTruthy();
    expect(json.start_url).toBeTruthy();
  });
});
