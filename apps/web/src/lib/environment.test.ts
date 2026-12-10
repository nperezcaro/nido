// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { applyDensity, applyTheme, resolveTheme } from "./environment.ts";

describe("resolveTheme", () => {
  it.each([
    ["system", true, "dark"],
    ["system", false, "light"],
    ["light", true, "light"],
    ["dark", false, "dark"],
  ] as const)("%s with prefers-dark=%s → %s", (preference, prefersDark, expected) => {
    expect(resolveTheme(preference, prefersDark)).toBe(expected);
  });
});

describe("applyTheme", () => {
  it("toggles the .dark class on <html> (shadcn's dark selector)", () => {
    applyTheme(document, "dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    applyTheme(document, "light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});

describe("applyDensity", () => {
  it("sets data-density=touch on coarse pointers only", () => {
    applyDensity(document, true);
    expect(document.documentElement.dataset.density).toBe("touch");
    applyDensity(document, false);
    expect(document.documentElement.dataset.density).toBeUndefined();
  });
});
