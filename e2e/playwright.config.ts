// Playwright (docs/qa-plan.md §1). Runs against the production build of the web app (`vite preview`), so the service
// worker and manifest are the real ones. The API is mocked per test until auth exists (N0-14); from then on journeys
// run against the compose stack.
import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  // Two workers by default: four (one per CPU) starve WebKit on a 4-CPU / 6 GB machine and turn waits into flakes.
  workers: Number(process.env.PW_WORKERS ?? 2),
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["html", { open: "never" }], ["list"]] : [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "es-CO",
    trace: "on-first-retry",
    video: "retain-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "iphone-webkit", use: { ...devices["iPhone 15"] } },
  ],
  webServer: {
    command: `pnpm --filter @nido/web build && pnpm --filter @nido/web exec vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
