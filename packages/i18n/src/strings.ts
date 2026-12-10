// The EN/ES string table (docs/design/nido-strings-round1.csv: key, es, en, note) → checks and catalogs.
// Build-time only (tests and scripts/build-catalogs.ts); the app imports the generated catalogs.
// The checks are the planning checker (docs/design/check-strings.mjs) as a function, so they run in every test run.
import { type MessageFormatElement, parse as parseIcu, TYPE } from "@formatjs/icu-messageformat-parser";
import { parse as parseCsv } from "csv-parse/sync";

export interface StringRow {
  key: string;
  es: string;
  en: string;
  note: string;
}

export interface Problem {
  key: string;
  message: string;
}

export type Catalog = { [key: string]: string | Catalog };

export function parseStrings(csv: string): StringRow[] {
  return parseCsv(csv, { columns: true, skip_empty_lines: true }) as StringRow[];
}

const KEY_PATTERN = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/;
const NAMES = /\b(Camila|Nicol[aá]s|Tom[aá]s)\b/;

type VariableKind = "simple" | "plural" | "select";

function variables(
  ast: MessageFormatElement[],
  problems: Problem[],
  key: string,
  acc = new Map<string, VariableKind>(),
) {
  for (const el of ast) {
    if (el.type === TYPE.argument || el.type === TYPE.number || el.type === TYPE.date || el.type === TYPE.time) {
      acc.set(el.value, acc.get(el.value) ?? "simple");
    }
    if (el.type === TYPE.plural || el.type === TYPE.select) {
      acc.set(el.value, el.type === TYPE.plural ? "plural" : "select");
      if (!el.options.other) problems.push({ key, message: `${el.value} has no 'other' branch` });
      for (const option of Object.values(el.options)) variables(option.value, problems, key, acc);
    }
    if (el.type === TYPE.tag) variables(el.children, problems, key, acc);
  }
  return acc;
}

export function checkStrings(rows: StringRow[]): Problem[] {
  const problems: Problem[] = [];
  const seen = new Set<string>();
  for (const { key, es, en } of rows) {
    const warn = (message: string) => problems.push({ key, message });
    if (seen.has(key)) warn("duplicate key");
    seen.add(key);
    if (!KEY_PATTERN.test(key)) warn("key is not dot-separated camelCase");
    if (!es?.trim() || !en?.trim()) {
      warn("empty translation");
      continue;
    }
    for (const [lang, text] of [
      ["es", es],
      ["en", en],
    ] as const) {
      if (text !== text.trim()) warn(`${lang}: leading/trailing spaces`);
      if (/ {2,}/.test(text)) warn(`${lang}: double space`);
      if (NAMES.test(text)) warn(`${lang}: a person's name is written into the text`);
      if (text.includes("'")) warn(`${lang}: straight apostrophe (ICU escape character)`);
      if (/\.\.\./.test(text)) warn(`${lang}: three dots instead of …`);
    }
    if (/[“”]/.test(es)) warn("es: English quotes in Spanish (use «»)");
    if (/[«»]/.test(en)) warn("en: Spanish quotes in English (use “”)");

    let a: Map<string, VariableKind> | undefined;
    let b: Map<string, VariableKind> | undefined;
    try {
      a = variables(parseIcu(es, { ignoreTag: true }), problems, key);
    } catch (error) {
      warn(`es: ICU parse error ${(error as Error).message}`);
    }
    try {
      b = variables(parseIcu(en, { ignoreTag: true }), problems, key);
    } catch (error) {
      warn(`en: ICU parse error ${(error as Error).message}`);
    }
    if (a && b) {
      const ka = [...a.keys()].sort().join(",");
      const kb = [...b.keys()].sort().join(",");
      if (ka !== kb) warn(`variables differ: es {${ka}} vs en {${kb}}`);
      for (const [name, kind] of a) {
        if (b.has(name) && b.get(name) !== kind) warn(`{${name}} is ${kind} in es but ${b.get(name)} in en`);
      }
    }
  }
  return problems;
}

export function toCatalogs(rows: StringRow[]): { es: Catalog; en: Catalog } {
  const es: Catalog = {};
  const en: Catalog = {};
  for (const { key, es: esText, en: enText } of rows) {
    place(es, key, esText);
    place(en, key, enText);
  }
  return { es, en };
}

function place(catalog: Catalog, key: string, text: string): void {
  const parts = key.split(".");
  let node = catalog;
  for (const part of parts.slice(0, -1)) {
    const next = node[part] ?? {};
    if (typeof next === "string")
      throw new Error(`"${key}" nests under "${parts.slice(0, parts.indexOf(part) + 1).join(".")}", which is a string`);
    node[part] = next;
    node = next;
  }
  const last = parts.at(-1) ?? key;
  if (typeof node[last] === "object") throw new Error(`"${key}" is both a string and a group`);
  node[last] = text;
}
