// Playwright (docs/qa-plan.md §1). Runs against the production build of the web app (`vite preview`), so the service
// worker and manifest are the real ones. The API is mocked per test until auth exists (N0-14); from then on journeys
// run against the compose stack.
import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./support/stack.ts";

const PORT = E2E.webPort;

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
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
  webServer: [
    {
      // The real server on the e2e database, signing in through the compose mock OIDC server.
      command: "node --env-file=../../.env src/main.ts",
      cwd: "../apps/server",
      url: `http://localhost:${E2E.serverPort}/healthz`,
      reuseExistingServer: !process.env.CI,
      env: {
        SERVER_PORT: String(E2E.serverPort),
        DATABASE_URL: E2E.appUrl,
        PUBLIC_URL: `http://localhost:${PORT}`,
        NIDO_ALLOWED_EMAILS: E2E.allowedEmails.join(","),
        OIDC_ISSUER: "http://localhost:8080/pocket-id",
        OIDC_CLIENT_ID: "nido-e2e",
        OIDC_CLIENT_SECRET: "nido-e2e-secret",
        SESSION_SECRET: "nido-e2e-session-secret-not-for-production",
      },
    },
    {
      command: `pnpm --filter @nido/web build && pnpm --filter @nido/web exec vite preview --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { SERVER_PORT: String(E2E.serverPort) },
    },
  ],
});
