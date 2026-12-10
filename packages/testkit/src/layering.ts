// Import rules between workspace packages (architecture.md §4, ADR-018). A test runs them over the repo.
import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join } from "node:path";

export interface SourceFile {
  /** Workspace package directory name, e.g. "domain" for packages/domain. */
  pkg: string;
  file: string;
  source: string;
}

export interface LayerViolation {
  pkg: string;
  file: string;
  specifier: string;
  rule: string;
}

const APPS = ["@nido/server", "@nido/web"];
const IO_LIBRARIES = ["pg", "kysely", "pg-boss", "hono", "react", "react-dom", "@aws-sdk", "@blocknote"];
const builtins = new Set(builtinModules);

const isBuiltin = (s: string): boolean => s.startsWith("node:") || builtins.has(s.split("/")[0] ?? s);
const isLibrary = (s: string, names: string[]): boolean => names.some((n) => s === n || s.startsWith(`${n}/`));
const isWorkspace = (s: string): boolean => s.startsWith("@nido/");

type Rule = { name: string; applies: (pkg: string) => boolean; forbids: (specifier: string) => boolean };

const RULES: Rule[] = [
  {
    name: "no package imports an app",
    applies: () => true,
    forbids: (s) => isLibrary(s, APPS),
  },
  {
    name: "domain is pure: no I/O, no outer layers",
    applies: (pkg) => pkg === "domain",
    forbids: (s) =>
      isBuiltin(s) || isLibrary(s, IO_LIBRARIES) || (isWorkspace(s) && !isLibrary(s, ["@nido/contracts"])),
  },
  {
    name: "contracts imports no other workspace package and no I/O",
    applies: (pkg) => pkg === "contracts",
    forbids: (s) => isBuiltin(s) || isWorkspace(s) || isLibrary(s, IO_LIBRARIES),
  },
  {
    name: "app use cases know nothing about HTTP, UI or the editor",
    applies: (pkg) => pkg === "app",
    forbids: (s) => isLibrary(s, ["hono", "react", "react-dom", "@blocknote", "@nido/editor-adapter", "@nido/web"]),
  },
];

const IMPORT_PATTERN = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

export function importsOf(source: string): string[] {
  return [...source.matchAll(IMPORT_PATTERN)].map((m) => m[1] ?? "");
}

export function findLayerViolations(files: SourceFile[]): LayerViolation[] {
  const violations: LayerViolation[] = [];
  for (const { pkg, file, source } of files) {
    for (const specifier of importsOf(source)) {
      for (const rule of RULES) {
        if (rule.applies(pkg) && rule.forbids(specifier)) {
          violations.push({ pkg, file, specifier, rule: rule.name });
        }
      }
    }
  }
  return violations;
}

/** Production sources of every workspace package (tests may use Node APIs and test tooling). */
export function scanWorkspace(root: string): SourceFile[] {
  const files: SourceFile[] = [];
  const pkgsDir = join(root, "packages");
  for (const pkg of readdirSync(pkgsDir)) {
    const srcDir = join(pkgsDir, pkg, "src");
    for (const entry of readdirSync(srcDir, { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(entry) || /\.test\.tsx?$/.test(entry)) continue;
      const file = join("packages", pkg, "src", entry);
      files.push({ pkg, file, source: readFileSync(join(root, file), "utf8") });
    }
  }
  return files;
}
