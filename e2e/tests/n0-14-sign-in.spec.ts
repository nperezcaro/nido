// N0-14 acceptance on the real stack: Pocket ID is the compose mock OIDC server; the database is nido_e2e.
import { expect, type Page, test } from "@playwright/test";
import { t } from "../support/app.ts";

test.describe.configure({ mode: "serial" });

/** One project only: the users and the order they sign up in are shared state in nido_e2e. */
function desktopOnly(): void {
  test.skip(test.info().project.name !== "desktop-chromium", "runs once, on desktop-chromium");
}

async function signInAs(page: Page, username: string, claims: Record<string, unknown>): Promise<void> {
  await page.goto("/sign-in");
  await page
    .getByRole("link", { name: t("es", "signIn.continue") })
    .locator("visible=true")
    .click();
  // The mock OIDC server's login form.
  await page.locator('input[name="username"]').fill(username);
  await page.locator('textarea[name="claims"]').fill(JSON.stringify(claims));
  await page.getByRole("button", { name: "Sign-in" }).click();
}

test.describe("@N0-14 sign-in with Pocket ID", () => {
  test("login → the shell shows the user's name", async ({ page }) => {
    desktopOnly();
    await signInAs(page, "sub-nicolas", { email: "nicolas@example.com", email_verified: true, name: "Nicolás" });
    await expect(page).toHaveURL(/\/w\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole("complementary", { name: t("es", "appShell.sidebar.label") }).getByText("Nicolás"),
    ).toBeVisible();
  });

  test("the second user lands in the same Home", async ({ page }) => {
    desktopOnly();
    await signInAs(page, "sub-camila", { email: "camila@example.com", email_verified: true, name: "Camila" });
    await expect(
      page.getByText(t("es", "appShell.sidebar.sharedWith", { name: "Nicolás" })).locator("visible=true"),
    ).toBeVisible();
  });

  test("a non-allowlisted email gets the friendly no-access screen", async ({ page }) => {
    desktopOnly();
    await signInAs(page, "sub-stranger", { email: "stranger@example.com", email_verified: true, name: "X" });
    await expect(page).toHaveURL(/\/sign-in\?error=no_access$/);
    await expect(page.getByText(t("es", "signIn.noAccess.title")).locator("visible=true")).toBeVisible();
    await expect(page.getByText(/stranger@example\.com/).locator("visible=true")).toBeVisible();
  });
});
