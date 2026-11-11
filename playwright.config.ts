import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const CI = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: 1,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Locally reuse the installed Chrome; CI installs Playwright's Chromium.
    channel: CI ? undefined : "chrome",
  },
  projects: [
    {
      name: "e2e",
      testIgnore: /screenshots\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], channel: CI ? undefined : "chrome" },
    },
    {
      name: "screenshots",
      testMatch: /screenshots\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], channel: CI ? undefined : "chrome" },
    },
  ],
  webServer: {
    // Fresh, seeded throwaway database for every run. CI builds in an earlier step.
    command: `npm run db:migrate -- --reset && npm run db:seed && ${CI ? "" : "npm run build && "}npm run start -- --hostname localhost --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    env: { DATABASE_URL: "file:e2e.db" },
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: "pipe",
  },
});
