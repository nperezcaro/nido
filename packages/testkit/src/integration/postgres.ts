// Plain Postgres helpers (no Vitest), usable from scripts such as packages/db type generation.
import { readFileSync } from "node:fs";
import pg from "pg";
import { REPO_ROOT } from "./images.ts";

export function databaseUrl(adminUrl: string, database: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

export async function adminQuery(adminUrl: string, sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Creates the cluster roles the migrations grant to (packages/db/bootstrap/roles.sql). Idempotent. */
export function createRoles(adminUrl: string): Promise<void> {
  return adminQuery(adminUrl, readFileSync(`${REPO_ROOT}packages/db/bootstrap/roles.sql`, "utf8"));
}
