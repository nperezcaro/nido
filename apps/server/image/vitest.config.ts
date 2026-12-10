import { defineConfig } from "vitest/config";

// The container image checks (N0-15) build nothing themselves and aren't part of `pnpm test`: run `pnpm image:build`
// then `pnpm test:image` (CI does it after building the image).
export default defineConfig({
  test: {
    name: "image",
    include: ["apps/server/image/**/*.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
