// `pnpm db:types`: regenerates src/schema.generated.ts from the migrations, reproducibly. It starts a throwaway
// Postgres 18 (same image as the dev stack), creates the roles, runs every migration, then runs kysely-codegen.
// `pnpm db:types --verify` fails instead of writing when the committed file is out of date (for CI).
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { adminQuery, createRoles, databaseUrl, migrate, startPostgres } from "@nido/testkit/tooling";

const run = promisify(execFile);
const packageDir = fileURLToPath(new URL("..", import.meta.url));
const verify = process.argv.includes("--verify");

// Partitions are created per day/month, so they would change the output over time; the parent tables are enough.
// schema_migrations belongs to dbmate and pgboss.* to pg-boss; we never query them through Kysely.
const EXCLUDE = "{public.schema_migrations,audit.change_*,telemetry.wide_event_*,pgboss.*}";

const postgres = await startPostgres();
try {
  const adminUrl = postgres.getConnectionUri();
  await createRoles(adminUrl);
  await adminQuery(adminUrl, "create database nido");
  const url = databaseUrl(adminUrl, "nido");
  await migrate(url);

  const args = [
    "exec",
    "kysely-codegen",
    "--dialect",
    "postgres",
    "--url",
    url,
    "--default-schema",
    "app",
    "--exclude-pattern",
    EXCLUDE,
    "--out-file",
    "src/schema.generated.ts",
    "--log-level",
    "error",
  ];
  if (verify) args.push("--verify");
  const { stdout, stderr } = await run("pnpm", args, { cwd: packageDir });
  process.stdout.write(stdout);
  process.stderr.write(stderr);
} finally {
  await postgres.stop();
}
