import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findLayerViolations, scanWorkspace } from "./layering.ts";

describe("findLayerViolations", () => {
  it("rejects I/O and outer-layer imports in packages/domain", () => {
    const violations = findLayerViolations([
      { pkg: "domain", file: "a.ts", source: 'import { readFile } from "node:fs";\nimport { db } from "@nido/db";' },
    ]);
    expect(violations.map((v) => v.specifier)).toEqual(["node:fs", "@nido/db"]);
  });

  it("allows packages/domain to import contracts and relative modules", () => {
    const violations = findLayerViolations([
      {
        pkg: "domain",
        file: "a.ts",
        source: 'import { z } from "zod";\nimport type { Block } from "@nido/contracts";\nimport { x } from "./x.ts";',
      },
    ]);
    expect(violations).toEqual([]);
  });

  it("keeps packages/contracts free of other workspace packages", () => {
    const violations = findLayerViolations([
      { pkg: "contracts", file: "a.ts", source: 'export * from "@nido/domain";' },
    ]);
    expect(violations).toHaveLength(1);
  });

  it("keeps HTTP and UI frameworks out of packages/app", () => {
    const violations = findLayerViolations([
      { pkg: "app", file: "a.ts", source: 'import { Hono } from "hono";\nconst r = await import("react");' },
    ]);
    expect(violations.map((v) => v.specifier)).toEqual(["hono", "react"]);
  });

  it("forbids any package from importing an app", () => {
    const violations = findLayerViolations([{ pkg: "db", file: "a.ts", source: 'import "@nido/server";' }]);
    expect(violations).toHaveLength(1);
  });
});

describe("the workspace", () => {
  it("follows the layering rules (architecture.md §4)", () => {
    const root = fileURLToPath(new URL("../../..", import.meta.url));
    expect(findLayerViolations(scanWorkspace(root))).toEqual([]);
  });
});
