// Playwright (docs/qa-plan.md §1). Runs against the production build of the web app (`vite preview`) and the real
// server on the compose stack, so the service worker, manifest and sign-in are the real ones.
// Browsers: locally the ones `playwright install` put on this machine; with PW_WS_ENDPOINT (pnpm e2e:image, CI) the
// pinned Playwright image's, reached over a WebSocket. Their requests to localhost come back to this machine
// (exposeNetwork), and only there are screenshots compared, so baselines don't depend on the host's fonts.
import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./support/stack.ts";

const PORT = E2E.webPort;
const remote = process.env.PW_WS_ENDPOINT;

export default defineConfig({
  testDir: "./tests",
  // Screenshots are only taken in the pinned image (Linux), so the path has no platform suffix.
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFileName}/{arg}-{projectName}{ext}",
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
    ...(remote ? { connectOptions: { wsEndpoint: remote, exposeNetwork: "<loopback>" } } : {}),
  },
  projects: [
    // Signs in once as each person and saves the sessions (tests/auth.setup.ts).
    { name: "setup", testMatch: /\.setup\.ts$/ },
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      dependencies: ["setup"],
    },
    { name: "iphone-webkit", use: { ...devices["iPhone 15"] }, dependencies: ["setup"] },
    {
      name: "desktop-webkit",
      use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } },
      dependencies: ["setup"],
    },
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
