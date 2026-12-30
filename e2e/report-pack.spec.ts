import { expect, test, type Browser, type Page } from "@playwright/test";
import ExcelJS from "exceljs";

// The semester report pack: figures that agree with the officer desk, both files,
// and officers only. Local stack only: each export is written to the audit trail.
const isLocal = (u = "") => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(u);
test.skip(!(process.env.E2E_LOCAL === "1" && isLocal(process.env.NEXT_PUBLIC_SUPABASE_URL) && isLocal(process.env.PLAYWRIGHT_BASE_URL)), "local stack only");

async function persona(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

test("an officer makes the pack, and its hours agree with the officer desk", async ({ browser }) => {
  const officer = await persona(browser, "Sister Noor");
  await officer.goto("/officer");
  const foot = officer.locator("#committees tfoot td");
  const falling = await foot.nth(3).innerText();
  const total = await foot.nth(4).innerText();
  await officer.getByRole("main").getByRole("link", { name: "Report pack" }).click();
  await expect(officer.getByRole("heading", { name: "Report pack", level: 1 })).toBeVisible();
  await expect(foot.nth(3)).toHaveText(falling);
  await expect(foot.nth(4)).toHaveText(total);

  const pdf = await officer.request.get((await officer.getByRole("link", { name: "Download PDF" }).getAttribute("href"))!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-disposition"]).toContain(".pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");

  const xlsx = await officer.request.get((await officer.getByRole("link", { name: "Excel" }).getAttribute("href"))!);
  expect(xlsx.status()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await xlsx.body()) as unknown as ArrayBuffer);
  const sheet = wb.getWorksheet("Committees")!;
  const last = (header: string) => sheet.lastRow!.getCell((sheet.getRow(1).values as unknown[]).indexOf(header)).value;
  expect(last("Hours claimed")).toBe(Number(total.replace(/,/g, "")));
  expect(`${last("Fallen away today")} fallen away, ${last("Slipping today")} slipping`).toBe(falling);

  await officer.goto("/officer/audit?area=audit");
  await expect(officer.getByText("made the report pack PDF").first()).toBeVisible();
  await expect(officer.getByText("made the report pack spreadsheet").first()).toBeVisible();
  await officer.context().close();
});

test("another period can be chosen, and a wrong one is explained", async ({ browser }) => {
  const officer = await persona(browser, "Sister Noor");
  await officer.goto("/officer/report");
  await officer.getByLabel("First day").fill("2020-02-01");
  await officer.getByLabel("Last day").fill("2020-06-30");
  await officer.getByRole("button", { name: "Show", exact: true }).click();
  await expect(officer.getByText("No records in this period")).toBeVisible();
  await expect(officer.getByRole("link", { name: "Download PDF" })).toHaveCount(0);
  await officer.goto("/officer/report?from=2026-06-30&to=2026-02-01");
  await expect(officer.getByText("The last day comes before the first.")).toBeVisible();
  expect((await officer.request.get("/api/exports/report-pack?from=2026-06-30&to=2026-02-01")).status()).toBe(400);
  await officer.context().close();
});

test("chairs and members cannot make it", async ({ browser }) => {
  for (const [name, lands] of [["Kwame Boateng", /\/officer$/], ["Amina Mensah", /\/dashboard/]] as const) {
    const page = await persona(browser, name);
    expect((await page.request.get("/api/exports/report-pack")).status()).toBe(403);
    await page.goto("/officer/report");
    await expect(page).toHaveURL(lands);
    await page.context().close();
  }
});
