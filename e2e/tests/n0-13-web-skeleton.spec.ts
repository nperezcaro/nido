// N0-13 acceptance: web skeleton (desktop-chromium + iphone-webkit).

import { HOME, me, mockMe, PERSONAL, t, visibleTexts } from "../support/app.ts";
import { expect, test } from "../support/fixtures.ts";

// Strings that are the same in both languages by design: the product name, people's names, the host, shortcuts.
const NEUTRAL = new Set(["Nido", "Nicolás", "Camila", "Personal", "Ctrl K", "N", "C"]); // N, C: avatar initials

test.describe("@N0-13 web skeleton", () => {
  test("the switcher shows Home and Personal", async ({ page }) => {
    await mockMe(page, me("es"));
    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`/w/${HOME}$`));

    const switcher = page
      .getByRole("radiogroup", { name: t("es", "appShell.sidebar.workspaceSwitch") })
      .locator("visible=true");
    await expect(switcher.getByRole("radio", { name: t("es", "common.workspace.home") })).toBeChecked();
    await expect(switcher.getByRole("radio", { name: t("es", "common.workspace.personal") })).not.toBeChecked();
    await expect(
      page.getByText(t("es", "appShell.sidebar.sharedWith", { name: "Camila" })).locator("visible=true"),
    ).toBeVisible();

    await switcher.getByText(t("es", "common.workspace.personal")).click();
    await expect(page).toHaveURL(new RegExp(`/w/${PERSONAL}$`));
    await expect(page.getByText(t("es", "appShell.sidebar.personalOnlyYou")).locator("visible=true")).toBeVisible();
  });

  test("signed out, you land on the sign-in page", async ({ page }) => {
    await mockMe(page, null);
    await page.goto(`/w/${HOME}`);
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { name: t("es", "signIn.title") }).locator("visible=true")).toBeVisible();
  });

  test("switching language changes every visible string", async ({ page }) => {
    await mockMe(page, null);
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: t("es", "signIn.title") }).locator("visible=true")).toBeVisible();
    const spanish = await visibleTexts(page);

    await page
      .getByRole("button", { name: t("es", "signIn.switchLanguage") })
      .locator("visible=true")
      .click();
    await expect(page.getByRole("heading", { name: t("en", "signIn.title") }).locator("visible=true")).toBeVisible();
    const english = await visibleTexts(page);

    const host = new URL(page.url()).host;
    expect(english.filter((s) => spanish.includes(s) && !NEUTRAL.has(s) && s !== host)).toEqual([]);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    // The choice sticks on this device.
    await page.reload();
    await expect(page.getByRole("heading", { name: t("en", "signIn.title") }).locator("visible=true")).toBeVisible();
  });

  test("the shell speaks the user's language", async ({ page }) => {
    await mockMe(page, me("es"));
    await page.goto(`/w/${HOME}`);
    await expect(
      page.getByText(t("es", "appShell.sidebar.sharedWith", { name: "Camila" })).locator("visible=true"),
    ).toBeVisible();
    const spanish = await visibleTexts(page);

    await page.unrouteAll();
    await mockMe(page, me("en"));
    await page.reload();
    await expect(
      page.getByText(t("en", "appShell.sidebar.sharedWith", { name: "Camila" })).locator("visible=true"),
    ).toBeVisible();
    const english = await visibleTexts(page);
    expect(english.filter((s) => spanish.includes(s) && !NEUTRAL.has(s))).toEqual([]);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`${scheme} theme renders with the design tokens`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await mockMe(page, me("es"));
      await page.goto(`/w/${HOME}`);
      const expected =
        scheme === "light"
          ? {
              dark: false,
              background: "rgb(251, 248, 243)",
              foreground: "rgb(43, 37, 32)",
              checked: "rgb(255, 253, 249)",
            }
          : { dark: true, background: "rgb(27, 24, 21)", foreground: "rgb(238, 231, 221)", checked: "rgb(35, 31, 27)" };
      await expect(page.locator("html")).toHaveClass(expected.dark ? /dark/ : /^(?!.*dark).*$/);
      await expect(page.locator("html")).toHaveCSS("background-color", expected.background);
      await expect(page.locator("html")).toHaveCSS("color", expected.foreground);
      const checked = page
        .getByRole("radio", { name: t("es", "common.workspace.home") })
        .locator("visible=true")
        .locator("xpath=..");
      await expect(checked).toHaveCSS("background-color", expected.checked); // `card`
      expect(await page.evaluate(() => document.fonts.check("16px Figtree"))).toBe(true);
    });
  }

  test("iPhone: touch density and the bottom tabs Páginas · Buscar · Nueva", async ({ page, isMobile }) => {
    test.skip(!isMobile, "iPhone layout only");
    await mockMe(page, me("es"));
    await page.goto(`/w/${HOME}`);
    await expect(page.locator("html")).toHaveAttribute("data-density", "touch");
    const tabs = page.getByRole("navigation", { name: t("es", "appShell.tabs.label") });
    await expect(tabs).toBeVisible();
    await expect(tabs.locator("> *")).toHaveText([
      t("es", "appShell.tabs.pages"),
      t("es", "appShell.tabs.search"),
      t("es", "appShell.tabs.new"),
    ]);
  });

  test("the PWA is installable (Chrome's installability check, which Lighthouse's PWA audit used)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "installability is a Chromium check");
    await mockMe(page, null);
    await page.goto("/sign-in");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    const cdp = await page.context().newCDPSession(page);
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    expect(installabilityErrors).toEqual([]);
    const manifest = await (await page.request.get("/manifest.webmanifest")).json();
    expect(manifest.icons.map((i: { purpose: string; sizes: string }) => `${i.sizes} ${i.purpose}`)).toEqual([
      "180x180 any",
      "512x512 any",
      "512x512 maskable",
      "any monochrome",
    ]);
  });
});
