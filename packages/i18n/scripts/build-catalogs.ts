// `pnpm --filter @nido/i18n build:catalogs`: regenerates src/locales/{es,en}.json from the string table after
// checking it. Never edit the JSON by hand; edit docs/design/nido-strings-round1.csv.
import { readFileSync, writeFileSync } from "node:fs";
import { checkStrings, parseStrings, toCatalogs } from "../src/strings.ts";

const csv = readFileSync(new URL("../../../docs/design/nido-strings-round1.csv", import.meta.url), "utf8");
const rows = parseStrings(csv);
const problems = checkStrings(rows);
if (problems.length > 0) {
  for (const p of problems) process.stderr.write(`${p.key}: ${p.message}\n`);
  process.exit(1);
}
const catalogs = toCatalogs(rows);
for (const locale of ["es", "en"] as const) {
  writeFileSync(
    new URL(`../src/locales/${locale}.json`, import.meta.url),
    `${JSON.stringify(catalogs[locale], null, 2)}\n`,
  );
}
process.stdout.write(`${rows.length} strings → src/locales/es.json, src/locales/en.json\n`);
