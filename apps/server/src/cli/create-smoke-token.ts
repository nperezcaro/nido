// `pnpm --filter @nido/server smoke-token`: prints a fresh 90-day API token (client "smoke", scope profile:read) for
// the smoke user, creating that user on first use. The token goes into the smoke Job's secret (N0-17, SOPS).
import { createDatabase, createSmokeToken, systemClock } from "@nido/app";
import { ConfigError, loadConfig } from "../config.ts";

try {
  const config = loadConfig(process.env, "worker");
  const db = createDatabase(config.databaseUrl, { maxConnections: 1 });
  process.stdout.write(`${await createSmokeToken(db, systemClock)}\n`);
  await db.destroy();
} catch (error) {
  process.stderr.write(`${error instanceof ConfigError ? error.message : String(error)}\n`);
  process.exit(1);
}
