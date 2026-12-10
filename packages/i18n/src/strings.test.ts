import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "./locales/en.json" with { type: "json" };
import es from "./locales/es.json" with { type: "json" };
import { checkStrings, parseStrings, type StringRow, toCatalogs } from "./strings.ts";

const csv = readFileSync(new URL("../../../docs/design/nido-strings-round1.csv", import.meta.url), "utf8");
const row = (key: string, es: string, en: string): StringRow => ({ key, es, en, note: "" });

describe("the string table (docs/design/nido-strings-round1.csv)", () => {
  const rows = parseStrings(csv);

  it("passes every check", () => {
    expect(checkStrings(rows)).toEqual([]);
  });

  it("matches the generated catalogs (run `pnpm --filter @nido/i18n build:catalogs` after editing the CSV)", () => {
    expect(toCatalogs(rows)).toEqual({ es, en });
  });
});

describe("checkStrings", () => {
  it.each([
    ["a duplicate key", [row("a.b", "x", "x"), row("a.b", "y", "y")], "duplicate key"],
    ["a key that isn't dot-separated camelCase", [row("Signin", "x", "x")], "not dot-separated camelCase"],
    ["an empty translation", [row("a.b", "x", " ")], "empty translation"],
    ["different variables", [row("a.b", "Hola {name}", "Hi {nombre}")], "variables differ"],
    [
      "a variable used as plural in one language only",
      [row("a.b", "{n, plural, other {# x}}", "{n} x")],
      "is plural in es",
    ],
    [
      "a plural without an 'other' branch",
      [row("a.b", "{n, plural, one {x}}", "{n, plural, one {x}}")],
      "MISSING_OTHER_CLAUSE",
    ],
    ["a straight apostrophe", [row("a.b", "x", "Don't")], "straight apostrophe"],
    ["three dots", [row("a.b", "Guardando...", "Saving…")], "three dots"],
    ["a person's name in the text", [row("a.b", "Hola Camila", "Hi {name}")], "person's name"],
    ["English quotes in Spanish", [row("a.b", "“x”", "“x”")], "English quotes in Spanish"],
    ["Spanish quotes in English", [row("a.b", "«x»", "«x»")], "Spanish quotes in English"],
    ["a double space", [row("a.b", "a  b", "a b")], "double space"],
    ["broken ICU syntax", [row("a.b", "{n, plural, one {x}", "x")], "ICU parse error"],
  ])("reports %s", (_, rows, message) => {
    expect(
      checkStrings(rows)
        .map((p) => p.message)
        .join(" | "),
    ).toContain(message);
  });
});

describe("toCatalogs", () => {
  it("nests keys by their dots, one catalog per language", () => {
    expect(toCatalogs([row("signIn.title", "Entra", "Sign in"), row("signIn.error.title", "Error", "Oops")])).toEqual({
      es: { signIn: { title: "Entra", error: { title: "Error" } } },
      en: { signIn: { title: "Sign in", error: { title: "Oops" } } },
    });
  });

  it("refuses a key that is both a string and a group", () => {
    expect(() => toCatalogs([row("a.b", "x", "x"), row("a.b.c", "y", "y")])).toThrow(/a\.b/);
  });
});
