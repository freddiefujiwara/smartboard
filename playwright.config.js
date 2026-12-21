import { defineConfig } from "@playwright/test";

// Verification for the LIVE freddiefujiwara.com staging preview.
// Read-only: no real login, no real data.
export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.check\.js$/,
  timeout: 90 * 1000,
  expect: { timeout: 15 * 1000 },
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "https://freddiefujiwara.com",
    trace: "retain-on-failure",
  },
});
