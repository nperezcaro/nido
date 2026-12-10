// `pnpm --filter @nido/web build:tokens`: regenerates src/styles/tokens.css from docs/design/tokens.json (a copy of
// the "Nido — Design System" artifact's project/tokens.json).
import { readFileSync, writeFileSync } from "node:fs";
import { tokensToCss } from "../src/styles/tokens.ts";

const tokens = JSON.parse(readFileSync(new URL("../../../docs/design/tokens.json", import.meta.url), "utf8"));
writeFileSync(new URL("../src/styles/tokens.css", import.meta.url), tokensToCss(tokens));
process.stdout.write("docs/design/tokens.json → apps/web/src/styles/tokens.css\n");
