// The base test for every spec (qa-plan §1): Playwright's `test` plus an `a11y` fixture (axe, WCAG 2.2 AA), the saved
// sessions the setup project writes, and whether the browsers are the pinned image's (screenshots only there).
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { test as base, expect } from "@playwright/test";

/** storageState files written by tests/auth.setup.ts (gitignored). */
export const AUTH = {
  nicolas: fileURLToPath(new URL("../.auth/nicolas.json", import.meta.url)),
  camila: fileURLToPath(new URL("../.auth/camila.json", import.meta.url)),
} as const;

/** True when the browsers run in the pinned Playwright image (pnpm e2e:image, CI), where screenshots are stable. */
export const inBrowserImage = Boolean(process.env.PW_WS_ENDPOINT);

const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export const test = base.extend<{ a11y: () => Promise<void> }>({
  a11y: async ({ page }, use) => {
    await use(async () => {
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG_AA).analyze();
      const report = violations.map(
        (v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.map((n) => `  ${n.target.join(" ")}`).join("\n")}`,
      );
      expect(report, "axe found accessibility violations").toEqual([]);
    });
  },
});

export { expect };
