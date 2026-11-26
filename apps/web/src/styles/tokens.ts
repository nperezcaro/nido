// "Nido — Design System" tokens.json → CSS variables with shadcn's names (light in :root, dark in .dark) plus a
// Tailwind v4 `@theme inline` block, so classes like bg-background, text-muted-foreground, rounded-lg, shadow-md and
// text-ui come straight from the design system. Used by scripts/build-tokens.ts; tokens.css is generated.

type Themed = string | { light: string; dark: string };
interface Token {
  name: string;
  value: Themed;
}
interface TypeStyle {
  name: string;
  fontSize: string;
  lineHeight: string;
  fontWeight: number;
}
export interface DesignTokens {
  color: { tokens: Token[] };
  type: { families: { sans: string; mono: string }; groups: { styles: TypeStyle[] }[] };
  radius: { tokens: Token[] };
  shadow: { tokens: Token[] };
  duration: { tokens: Token[] };
  easing: { tokens: Token[] };
  size: { tokens: Token[] };
}

type Theme = "light" | "dark";

const valueFor = (token: Token, theme: Theme): string =>
  typeof token.value === "string" ? token.value : token.value[theme];

function resolve(tokens: Token[], theme: Theme): Map<string, string> {
  const raw = new Map(tokens.map((t) => [t.name, valueFor(t, theme)]));
  const out = new Map<string, string>();
  for (const [name, value] of raw) {
    let v = value;
    for (let hops = 0; v.startsWith("{") && hops < 5; hops++) {
      const target = raw.get(v.slice(1, -1));
      if (target === undefined) throw new Error(`token ${name} references unknown ${v}`);
      v = target;
    }
    out.set(name, v);
  }
  return out;
}

const decls = (entries: Iterable<[string, string]>, indent = "  ") =>
  [...entries].map(([name, value]) => `${indent}--${name}: ${value};`).join("\n");

export function tokensToCss(t: DesignTokens): string {
  const colorsLight = resolve(t.color.tokens, "light");
  const colorsDark = resolve(t.color.tokens, "dark");
  const shadowsLight = resolve(t.shadow.tokens, "light");
  const shadowsDark = resolve(t.shadow.tokens, "dark");
  const plain = (tokens: Token[]) => tokens.map((tok): [string, string] => [tok.name, valueFor(tok, "light")]);
  const styles = t.type.groups.flatMap((g) => g.styles);

  const themeInline = [
    ...[...colorsLight.keys()].map((n): [string, string] => [`color-${n}`, `var(--${n})`]),
    ["font-sans", "var(--font-sans)"] as [string, string],
    ["font-mono", "var(--font-mono)"] as [string, string],
    ...t.radius.tokens.map((tok): [string, string] => [tok.name, `var(--${tok.name})`]),
    ...t.shadow.tokens
      .filter((tok) => tok.name !== "focus-ring")
      .map((tok): [string, string] => [tok.name, `var(--${tok.name})`]),
  ];
  const typeScale = styles
    .map(
      (s) =>
        `  --text-${s.name}: ${s.fontSize};\n  --text-${s.name}--line-height: ${s.lineHeight};\n  --text-${s.name}--font-weight: ${s.fontWeight};`,
    )
    .join("\n");

  return `/* GENERATED from docs/design/tokens.json by apps/web/scripts/build-tokens.ts. Don't edit by hand. */

:root {
  color-scheme: light;
${decls(colorsLight)}
${decls(shadowsLight)}
  --font-sans: ${t.type.families.sans};
  --font-mono: ${t.type.families.mono};
${decls(plain(t.radius.tokens))}
${decls(plain(t.duration.tokens))}
${decls(plain(t.easing.tokens))}
${decls(plain(t.size.tokens))}
}

.dark {
  color-scheme: dark;
${decls(colorsDark)}
${decls(shadowsDark)}
}

@theme inline {
${decls(themeInline)}
${typeScale}
}
`;
}
