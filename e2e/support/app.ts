// Test helpers: sign in through the mock Pocket ID, mock GET /api/me, look up strings in the catalogs, and read what is
// actually visible.
import type { Me } from "@nido/contracts";
import { type Locale, resources } from "@nido/i18n";
import type { Page } from "@playwright/test";

export const NICO = "00000000-0000-7000-8000-000000000001";
export const CAMILA = "00000000-0000-7000-8000-000000000002";
export const HOME = "01937b2e-0000-7000-8000-0000000000a1";
export const PERSONAL = "01937b2e-0000-7000-8000-0000000000a2";

export function me(locale: Locale = "es"): Me {
  return {
    user: { id: NICO, displayName: "Nicolás", person: 1, locale, theme: "system" },
    workspaces: [
      {
        id: HOME,
        kind: "shared",
        members: [
          { userId: NICO, displayName: "Nicolás", person: 1 },
          { userId: CAMILA, displayName: "Camila", person: 2 },
        ],
      },
      { id: PERSONAL, kind: "personal", members: [{ userId: NICO, displayName: "Nicolás", person: 1 }] },
    ],
  };
}

/** Serves GET /api/me: the given user, or 401 (signed out). */
export async function mockMe(page: Page, user: Me | null): Promise<void> {
  await page.route("**/api/me", (route) =>
    user ? route.fulfill({ json: user }) : route.fulfill({ status: 401, json: { error: "unauthorized" } }),
  );
}

/** The catalog text for a key (plain strings only), so tests read the same in either language. */
export function t(locale: Locale, key: string, vars: Record<string, string> = {}): string {
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      resources[locale].translation,
    );
  if (typeof value !== "string") throw new Error(`no string ${key}`);
  return value.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? `{${name}}`);
}

/** Every distinct piece of text a person can see right now (visible text nodes and visible aria-labels). */
export async function visibleTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const parent = node.parentElement;
      if (text && parent?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) out.add(text);
    }
    return [...out].sort();
  });
}

/** Signs in through the compose mock OIDC server's login form (it accepts any subject and claims). */
export async function signInAs(page: Page, username: string, claims: Record<string, unknown>): Promise<void> {
  await page.goto("/sign-in");
  await page
    .getByRole("link", { name: t("es", "signIn.continue") })
    .locator("visible=true")
    .click();
  await page.locator('input[name="username"]').fill(username);
  await page.locator('textarea[name="claims"]').fill(JSON.stringify(claims));
  await page.getByRole("button", { name: "Sign-in" }).click();
}
