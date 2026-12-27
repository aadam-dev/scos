import { expect, test, type Browser, type Page } from "@playwright/test";

// A certificate from download to public check, withdrawal and back. Local stack only: it writes records.
const isLocal = (u = "") => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(process.env.NEXT_PUBLIC_SUPABASE_URL) && isLocal(process.env.PLAYWRIGHT_BASE_URL)), "local stack only");
test.describe.configure({ mode: "serial" });

async function persona(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

let code = "";

test("a member downloads a certificate, and anyone can check it", async ({ browser, page }) => {
  const amina = await persona(browser, "Amina");
  for (let n = 0; n < 2; n++) {
    const pdf = await amina.request.get("/api/exports/certificate");
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  }
  await amina.goto("/reports");
  const href = (await amina.getByRole("link", { name: "See its check page" }).getAttribute("href"))!;
  code = href.split("/").pop()!;
  await amina.goto("/admin/certificates");
  await expect(amina).not.toHaveURL(/admin\/certificates/);

  // Signed out, typing the code by hand in lower case.
  await page.goto("/verify");
  await page.getByLabel("Certificate code").fill(code.toLowerCase().replaceAll("-", " "));
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByRole("heading", { name: "This certificate is genuine" })).toBeVisible();
  await expect(page.getByText("Amina Mensah")).toBeVisible();
  await expect(page.getByText("Accra Student Committee", { exact: true })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await amina.context().close();
});

test("wrong and made-up codes are told apart", async ({ page }) => {
  await page.goto("/verify?code=123");
  await expect(page.getByText("That isn't a full code")).toBeVisible();
  await page.goto("/verify/0000-0000-0000");
  await expect(page.getByRole("heading", { name: "No certificate has this code" })).toBeVisible();
  await page.goto("/verify/%3Cscript%3E");
  await expect(page.getByRole("heading", { name: "No certificate has this code" })).toBeVisible();
});

test("a chair withdraws it, the public page says so without the reason, and an officer restores it", async ({ browser, page }) => {
  const chair = await persona(browser, "Kwame");
  await chair.goto(`/admin/certificates?q=${code}`);
  await chair.locator("summary", { hasText: "Withdraw" }).click();
  await chair.getByLabel("Reason for withdrawing").fill("E2E wrong hours");
  await chair.getByRole("button", { name: "Withdraw certificate" }).click();
  await expect(chair.getByText("E2E wrong hours")).toBeVisible();

  await page.goto(`/verify/${code}`);
  await expect(page.getByRole("heading", { name: "This certificate was withdrawn" })).toBeVisible();
  expect(await page.content()).not.toContain("E2E wrong hours");

  const amina = await persona(browser, "Amina");
  expect((await amina.request.get("/api/exports/certificate")).status()).toBe(409);
  await amina.goto("/notifications");
  await expect(amina.getByText("Your certificate was withdrawn").first()).toBeVisible();

  const officer = await persona(browser, "Sister Noor");
  await officer.goto(`/officer/certificates?q=${code}`);
  await officer.getByRole("button", { name: "Restore Amina Mensah's certificate" }).click();
  await expect(officer.locator("summary", { hasText: "Withdraw" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "This certificate is genuine" })).toBeVisible();
  await officer.goto("/officer/audit?area=logbook");
  await expect(officer.getByText("withdrew the certificate of").first()).toBeVisible();
  for (const p of [chair, amina, officer]) await p.context().close();
});
