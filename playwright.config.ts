import { defineConfig, devices } from "@playwright/test";

/** Phones run the notices, what the style promises a finger and what engines do differently; the rest, the desktop. */
const PHONE_SPECS =
  /(notices.*|base-states|base-style\.mobile|charts\.mobile|session-read|listing|forms|popovers|csv)\.spec\.ts/;

const DESKTOP = { width: 1280, height: 900 };

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://localhost:5174", viewport: DESKTOP },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: DESKTOP } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: DESKTOP } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: DESKTOP } },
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
