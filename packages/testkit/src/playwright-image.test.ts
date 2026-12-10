// The e2e browsers run in the pinned Playwright image (docker/compose.yaml, service `playwright`), driven by the
// Playwright client from e2e/package.json. Client and browsers must be the same version, or connecting fails (and
// screenshots would change). Renovate updates both in one PR (the `playwright` group); this catches a half-done bump.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { composeImage, REPO_ROOT } from "./integration/images.ts";

describe("Playwright browser image", () => {
  it("is pinned by digest and matches @playwright/test's version", () => {
    const e2e = JSON.parse(readFileSync(`${REPO_ROOT}e2e/package.json`, "utf8")) as {
      devDependencies: Record<string, string>;
    };
    const client = e2e.devDependencies["@playwright/test"];
    expect(client).toMatch(/^\d+\.\d+\.\d+$/);
    expect(composeImage("playwright")).toMatch(
      new RegExp(`^mcr\\.microsoft\\.com/playwright:v${client?.replaceAll(".", "\\.")}-noble@sha256:[0-9a-f]{64}$`),
    );
  });
});
