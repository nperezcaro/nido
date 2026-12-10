// N0-16 acceptance: the Playwright base setup (qa-plan §1). Accessibility through the `a11y` fixture (axe), screenshot
// baselines rendered in the pinned browser image, and sessions saved once per person by the setup project.

import { t } from "../support/app.ts";
import { AUTH, expect, inBrowserImage, test } from "../support/fixtures.ts";

const SCHEMES = ["light", "dark"] as const;

test.describe("@N0-16 Playwright base", () => {
  for (const scheme of SCHEMES) {
    test(`the sign-in page passes the accessibility check (${scheme})`, async ({ page, a11y }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/sign-in");
      await expect(page.getByRole("link", { name: t("es", "signIn.continue") }).first()).toBeVisible();
      await a11y();
    });

    test(`the sign-in page matches its screenshot (${scheme})`, async ({ page }, info) => {
      test.skip(!inBrowserImage, "screenshots are rendered only in the pinned browser image (pnpm e2e:image)");
      test.skip(info.project.name === "desktop-webkit", "baselines: desktop-chromium and iphone-webkit");
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/sign-in");
      await expect(page.getByRole("link", { name: t("es", "signIn.continue") }).first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`sign-in-${scheme}.png`, { fullPage: true });
    });
  }

  test.describe("with Nicolás's saved session", () => {
    test.use({ storageState: AUTH.nicolas });

    test("the shell opens without signing in", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL(/\/w\/[0-9a-f-]{36}$/);
      // Both layouts show who Hogar is shared with (the iPhone shell shows Nicolás only as an avatar).
      await expect(
        page.getByText(t("es", "appShell.sidebar.sharedWith", { name: "Camila" })).locator("visible=true"),
      ).toBeVisible();
    });
  });
});
