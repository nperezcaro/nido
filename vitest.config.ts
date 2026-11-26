import { defineConfig } from "vitest/config";

// One Vitest run over every workspace package; each package is a project (its own vite/vitest config if present).
// Coverage gates (architecture.md §10): packages/domain ≥ 90% lines, everything else ≥ 70%. A floor, not a goal.
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*"],
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**/*.{ts,tsx}", "apps/*/src/**/*.{ts,tsx}"],
      exclude: [
        "**/*.test.{ts,tsx}",
        // Process entrypoints only wire things together; their behaviour is covered by the smoke suite (N0-17).
        "apps/server/src/main.ts",
        "apps/web/src/main.tsx",
        // Temporary dev page from N0-03; N0-13 replaces it with the tested web shell.
        "apps/web/src/health-page.tsx",
      ],
      reporter: ["text-summary", "text", "html"],
      thresholds: {
        lines: 70,
        "packages/domain/src/**": { lines: 90 },
      },
    },
  },
});
