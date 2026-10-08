import { defineConfig, devices } from "@playwright/test";

// End-to-end tests of the built site. Every /api call is answered from e2e/fixtures
// (recorded real scans), so runs are fast, offline and deterministic.
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 }, // headroom for a busy or thermally throttled host
  retries: process.env.CI ? 1 : 0,
  // Animation timing tests get starved with a worker per core; half the cores keeps them stable
  workers: "50%",
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://localhost:4173", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    // Firefox lays out position:fixed / stacking differently (glass backdrop-filter); see e2e tests
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
  webServer: {
    command: "npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
});
