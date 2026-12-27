import { defineConfig, devices } from "@playwright/test";

/** Phones run the notices and what the style promises a finger; the rest is checked on the desktop project. */
const PHONE_SPECS = /(notices.*|base-style\.mobile|charts\.mobile)\.spec\.ts/;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://localhost:5174", viewport: { width: 1280, height: 900 } },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    { name: "mobile-chromium", testMatch: PHONE_SPECS, use: { ...devices["Pixel 7"] } },
    { name: "mobile-webkit", testMatch: PHONE_SPECS, use: { ...devices["iPhone 14"] } },
  ],
  webServer: {
    command: "npm run playground",
    url: "http://localhost:5174",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
