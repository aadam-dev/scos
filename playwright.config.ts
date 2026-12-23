import { defineConfig, devices } from "@playwright/test";

/**
 * E2E config.
 *
 * - Local (default): starts `npm run dev` and tests http://127.0.0.1:3000.
 * - Remote: set PLAYWRIGHT_BASE_URL to a STAGING deployment. Never point E2E at
 *   production — see docs/staging/README.md.
 *
 * First run on a new machine: `npx playwright install chromium`
 */
const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const useLocalServer = !process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // The local-stack specs (E2E_LOCAL=1) share the demo accounts and change them
  // (one suspends a member), so they run one at a time.
  workers: process.env.E2E_LOCAL === "1" ? 1 : undefined,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: useLocalServer
    ? {
        command: "npm run dev",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      }
    : undefined,
});
