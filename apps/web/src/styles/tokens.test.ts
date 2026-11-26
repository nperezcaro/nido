import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tokensToCss } from "./tokens.ts";

const tokens = JSON.parse(readFileSync(new URL("../../../../docs/design/tokens.json", import.meta.url), "utf8"));

describe("design tokens → CSS", () => {
  const css = tokensToCss(tokens);

  it("matches the committed tokens.css (run `pnpm --filter @nido/web build:tokens` after updating tokens.json)", () => {
    expect(readFileSync(new URL("./tokens.css", import.meta.url), "utf8")).toBe(css);
  });

  it("puts light colours in :root and dark colours in .dark, with shadcn names", () => {
    const root = css.slice(css.indexOf(":root {"), css.indexOf(".dark {"));
    const dark = css.slice(css.indexOf(".dark {"));
    expect(root).toContain("--background: #fbf8f3;");
    expect(root).toContain("--primary: #a8482a;");
    expect(dark).toContain("--background: #1b1815;");
    expect(dark).toContain("--primary: #e59a6e;");
  });

  it("resolves {references} to the referenced colour of the same theme", () => {
    const root = css.slice(css.indexOf(":root {"), css.indexOf(".dark {"));
    const dark = css.slice(css.indexOf(".dark {"));
    expect(root).toContain("--card-foreground: #2b2520;");
    expect(dark).toContain("--card-foreground: #eee7dd;");
    expect(css).not.toMatch(/: \{[a-z-]+\};/);
  });

  it("maps every colour into Tailwind's theme, plus radii, shadows, fonts and type styles", () => {
    expect(css).toContain("@theme inline {");
    expect(css).toContain("--color-person-1: var(--person-1);");
    expect(css).toContain("--color-blue-bg: var(--blue-bg);");
    expect(css).toContain("--radius-xl: var(--radius-xl);");
    expect(css).toContain("--shadow-md: var(--shadow-md);");
    expect(css).toContain("--font-sans: var(--font-sans);");
    expect(css).toMatch(/--text-ui: 14px;\n\s+--text-ui--line-height: 20px;\n\s+--text-ui--font-weight: 450;/);
  });

  it("themes shadows: light ones in :root, dark ones in .dark", () => {
    const dark = css.slice(css.indexOf(".dark {"));
    expect(dark).toContain("--shadow-md: 0 8px 20px -4px #000000b3, 0 0 0 1px #ffffff0a;");
  });
});
