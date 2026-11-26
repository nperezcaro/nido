import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { resources } from "@nido/i18n";
import { describe, expect, it } from "vitest";
import { createI18n } from "./i18n.ts";

describe("createI18n", () => {
  it("formats ICU plurals in both languages", async () => {
    const es = await createI18n("es");
    const en = await createI18n("en");
    expect(es.t("common.count.pages", { count: 1 })).toBe("1 página");
    expect(es.t("common.count.pages", { count: 3 })).toBe("3 páginas");
    expect(en.t("common.count.pages", { count: 3 })).toBe("3 pages");
  });

  it("fills variables", async () => {
    expect((await createI18n("es")).t("appShell.sidebar.sharedWith", { name: "Camila" })).toBe("Compartido con Camila");
  });
});

describe("strings used in the code", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
    });
  const lookup = (catalog: object, key: string) =>
    key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalog);

  it("all exist in both catalogs", () => {
    const src = new URL(".", import.meta.url).pathname;
    const used = new Set(
      files(src).flatMap((f) =>
        [...readFileSync(f, "utf8").matchAll(/\bt\(\s*"([a-zA-Z0-9.]+)"/g)].map((m) => m[1] ?? ""),
      ),
    );
    expect(used.size).toBeGreaterThan(10);
    const missing = [...used].filter(
      (k) =>
        typeof lookup(resources.es.translation, k) !== "string" ||
        typeof lookup(resources.en.translation, k) !== "string",
    );
    expect(missing).toEqual([]);
  });
});
