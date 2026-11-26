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

/** Runs one query on a fresh connection and returns its rows (for fixtures and assertions in tests). */
export async function queryRows<T = Record<string, unknown>>(
  url: string,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql, params)).rows as T[];
  } finally {
    await client.end();
  }
}

/** Local-only runtime login (packages/db/bootstrap/local-logins.sql). */
export const LOCAL_APP_LOGIN = { user: "nido_app", password: "nido_app" };

/**
 * Creates the cluster roles the migrations grant to and enables their local logins
 * (packages/db/bootstrap/roles.sql + local-logins.sql). Idempotent.
 */
export async function createRoles(adminUrl: string): Promise<void> {
  for (const file of ["roles.sql", "local-logins.sql"]) {
    await adminQuery(adminUrl, readFileSync(`${REPO_ROOT}packages/db/bootstrap/${file}`, "utf8"));
  }
}

/** The same database, connected as the runtime role `nido_app`. */
export function appUrl(url: string): string {
  const target = new URL(url);
  target.username = LOCAL_APP_LOGIN.user;
  target.password = LOCAL_APP_LOGIN.password;
  return target.toString();
}
