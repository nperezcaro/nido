import { defineConfig } from "vitest/config";

// One Vitest run over the whole repo, split into projects:
// - unit: `*.test.ts` in packages and the server; no Docker, milliseconds per file.
// - integration: `*.int.test.ts`; a global setup starts Postgres 18 + Garage with Testcontainers, migrates a template
//   database, and each test file clones its own database from it (packages/testkit/src/integration).
// - apps/web: uses its own vite.config.ts (browser tests arrive in N0-13).
// Coverage gates (architecture.md §10): packages/domain ≥ 90% lines, everything else ≥ 70%. A floor, not a goal.
export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: "unit",
          include: ["packages/*/src/**/*.test.ts", "apps/server/src/**/*.test.ts"],
          exclude: ["**/*.int.test.ts", "**/node_modules/**"],
        },
      },
      {
        test: {
          name: "integration",
          include: ["packages/*/src/**/*.int.test.ts", "apps/server/src/**/*.int.test.ts"],
          globalSetup: ["packages/testkit/src/integration/global-setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      "apps/web",
    ],
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.{ts,tsx}", "apps/*/src/**/*.{ts,tsx}"],
      exclude: [
        "**/*.test.{ts,tsx}",
        // Process entrypoints only wire things together; spawned-process tests and the smoke suite (N0-17) cover them.
        "apps/server/src/main.ts",
        "apps/server/src/worker.ts",
        "apps/web/src/main.tsx",
        // Temporary dev page from N0-03; N0-13 replaces it with the tested web shell.
        "apps/web/src/health-page.tsx",
        // Runs in Vitest's main process, which coverage cannot see; every integration run exercises it.
        "packages/testkit/src/integration/global-setup.ts",
        "packages/testkit/src/integration/containers.ts",
      ],
      reporter: ["text-summary", "text", "html"],
      thresholds: {
        lines: 70,
        "packages/domain/src/**": { lines: 90 },
      },
    },
  },
});
