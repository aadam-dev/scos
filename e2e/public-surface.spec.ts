import { expect, test } from "@playwright/test";

/** UC public surface — map, events, impact, committees. */
test.describe("public global surface", () => {
  test("/committees renders map or fallback", async ({ page }) => {
    const response = await page.goto("/committees");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("body")).toContainText(/committee|Palestine|Student/i);
  });

  test("/events calendar responds", async ({ page }) => {
    const response = await page.goto("/events");
    expect(response?.status()).toBe(200);
    await expect(page.locator("body")).toBeVisible();
  });

  test("/impact shows totals", async ({ page }) => {
    await page.goto("/impact");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Impact/i);
    await expect(page.locator("body")).toContainText(/committees|hours|countries/i);
  });

  test("service worker script is served", async ({ request }) => {
    const res = await request.get("/sw.js");
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).toContain("scos-offline-activities");
  });
});
