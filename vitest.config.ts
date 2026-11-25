import { defineConfig } from "vitest/config";

// Each workspace package is a Vitest project. N0-04 adds coverage thresholds (domain ≥ 90%, rest ≥ 70%).
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*"],
    passWithNoTests: true,
  },
});
