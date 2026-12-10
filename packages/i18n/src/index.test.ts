import { describe, expect, it } from "vitest";
import { pickLocale, resources } from "./index.ts";

describe("pickLocale", () => {
  it.each([
    [["es-CO", "en"], "es"],
    [["en-US"], "en"],
    [["fr-FR", "es-419"], "es"],
    [["de-DE"], "es"],
    [[], "es"],
  ])("picks %j → %s (first supported language, Spanish by default)", (languages, expected) => {
    expect(pickLocale(languages)).toBe(expected);
  });
});

describe("resources", () => {
  it("has the same keys in both languages", () => {
    const keys = (o: object, prefix = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
    expect(keys(resources.en.translation).sort()).toEqual(keys(resources.es.translation).sort());
    expect(keys(resources.es.translation).length).toBeGreaterThan(300);
  });
});
