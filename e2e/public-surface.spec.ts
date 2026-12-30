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
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("IOU Student Committees, in one place");
    await expect(page.locator("body")).toContainText(/committees|hours|countries/i);
  });

  test("service worker script is served", async ({ request }) => {
    const res = await request.get("/sw.js");
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).toContain("scos-offline-activities");
  });
});

test("a form that needs correcting keeps what was typed and says what to change", async ({ page }) => {
  await page.goto("/internships");
  await page.getByLabel("Full name").fill("Áïshah Ọ̀ṣun");
  await page.getByLabel("Email").fill("name@place");
  await page.getByLabel("Why would you like to join?").fill("I would like to help at the Friday booth.");
  await page.getByRole("button", { name: "Submit interest" }).click();
  await expect(page.getByText(/Check your email address/)).toBeVisible();
  await expect(page.getByLabel("Full name")).toHaveValue("Áïshah Ọ̀ṣun");
  await expect(page.getByLabel("Why would you like to join?")).toHaveValue(/Friday booth/);
});

test("mistyped and garbled addresses still help the visitor", async ({ page, request }) => {
  await page.goto("/committees/atlantis-sc");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Find a committee" })).toBeVisible();
  expect((await request.get("/verify/%E0%A4")).status()).toBeLessThan(500);
});
