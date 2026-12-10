// dbmate, the pinned static binary from its npm package (ADR-002), driven against packages/db/migrations.
import { execFile } from "node:child_process";
import { readdirSync } from "node:fs";
import { promisify } from "node:util";
import { resolveBinary } from "dbmate";
import { REPO_ROOT } from "./images.ts";

const run = promisify(execFile);

export const MIGRATIONS_DIR = `${REPO_ROOT}packages/db/migrations`;

/** The migration files dbmate will apply, by version (the digits before the first "_"), in order. */
export function migrationVersions(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .map((file) => file.split("_")[0] ?? file)
    .sort();
}

async function dbmate(url: string, command: string): Promise<void> {
  const target = new URL(url);
  target.searchParams.set("sslmode", "disable");
  await run(resolveBinary(), [
    "--url",
    target.toString(),
    "--migrations-dir",
    MIGRATIONS_DIR,
    "--no-dump-schema",
    command,
  ]);
}

/** `dbmate up`: applies every pending migration. */
export async function migrate(url: string): Promise<void> {
  // dbmate refuses an empty migrations directory.
  if (migrationVersions().length === 0) return;
  await dbmate(url, "up");
}

/** `dbmate rollback`: reverts the most recent migration. */
export function rollback(url: string): Promise<void> {
  return dbmate(url, "rollback");
}
