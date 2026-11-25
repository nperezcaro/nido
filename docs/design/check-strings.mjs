// Validates the EN/ES string table: CSV shape, keys, ICU syntax, variable parity, and house rules.
import { readFileSync } from "node:fs";
import { parse as parseCsv } from "csv-parse/sync";
import { parse as parseIcu, TYPE } from "@formatjs/icu-messageformat-parser";

const file = process.argv[2];
const rows = parseCsv(readFileSync(file, "utf8"), { columns: true, skip_empty_lines: true });
const problems = [];
const warn = (key, msg) => problems.push({ key, msg });

function args(ast, acc = new Map()) {
  for (const el of ast) {
    if (el.type === TYPE.argument || el.type === TYPE.number || el.type === TYPE.date || el.type === TYPE.time) {
      acc.set(el.value, acc.get(el.value) ?? "simple");
    }
    if (el.type === TYPE.plural || el.type === TYPE.select) {
      acc.set(el.value, el.type === TYPE.plural ? "plural" : "select");
      if (!el.options.other) problems.push({ key: "?", msg: `${el.value} has no 'other' branch` });
      for (const opt of Object.values(el.options)) args(opt.value, acc);
    }
    if (el.type === TYPE.tag) args(el.children, acc);
  }
  return acc;
}

const seen = new Set();
const keyPattern = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/;
const names = /\b(Camila|Nicol[aá]s|Tom[aá]s)\b/;

for (const r of rows) {
  const { key, es, en } = r;
  if (seen.has(key)) warn(key, "duplicate key");
  seen.add(key);
  if (!keyPattern.test(key)) warn(key, "key is not dot-separated camelCase");
  if (!es?.trim() || !en?.trim()) warn(key, "empty translation");
  for (const [lang, text] of [["es", es], ["en", en]]) {
    if (text !== text.trim()) warn(key, `${lang}: leading/trailing spaces`);
    if (/ {2,}/.test(text)) warn(key, `${lang}: double space`);
    if (names.test(text)) warn(key, `${lang}: a person's name is written into the text`);
    if (text.includes("'")) warn(key, `${lang}: straight apostrophe (ICU escape character)`);
    if (/\.\.\./.test(text)) warn(key, `${lang}: three dots instead of …`);
  }
  if (/[“”]/.test(es)) warn(key, "es: English quotes in Spanish (use «»)");
  if (/[«»]/.test(en)) warn(key, "en: Spanish quotes in English (use “”)");
  let a, b;
  try { a = args(parseIcu(es, { ignoreTag: true })); } catch (e) { warn(key, `es: ICU parse error ${e.message}`); }
  try { b = args(parseIcu(en, { ignoreTag: true })); } catch (e) { warn(key, `en: ICU parse error ${e.message}`); }
  if (a && b) {
    const ka = [...a.keys()].sort().join(","), kb = [...b.keys()].sort().join(",");
    if (ka !== kb) warn(key, `variables differ: es {${ka}} vs en {${kb}}`);
    for (const [v, kind] of a) if (b.has(v) && b.get(v) !== kind) warn(key, `{${v}} is ${kind} in es but ${b.get(v)} in en`);
  }
}

const namespaces = {};
for (const r of rows) { const ns = r.key.split(".")[0]; namespaces[ns] = (namespaces[ns] ?? 0) + 1; }
console.log(JSON.stringify({ strings: rows.length, namespaces, problems }, null, 2));
