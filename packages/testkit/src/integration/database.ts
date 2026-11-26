// A fresh database per test file, cloned from the migrated template (cheap: a file copy inside Postgres).
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, inject } from "vitest";
import type { IntegrationEnv } from "./env.ts";

export interface TestDatabase {
  name: string;
  /** Superuser connection string for this database. */
  url: string;
  drop(): Promise<void>;
}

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

export async function createTestDatabase(env: IntegrationEnv): Promise<TestDatabase> {
  const { adminUrl, templateDatabase } = env.postgres;
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  await adminQuery(adminUrl, `create database "${name}" template "${templateDatabase}"`);
  return {
    name,
    url: databaseUrl(adminUrl, name),
    drop: () => adminQuery(adminUrl, `drop database if exists "${name}" with (force)`),
  };
}

/**
 * Gives the calling test file its own database for all of its tests and drops it afterwards.
 * The returned object is filled in `beforeAll`; read its fields inside tests or hooks, not at module level.
 */
export function useTestDatabase(): TestDatabase {
  const handle: TestDatabase = {
    name: "",
    url: "",
    drop: async () => {},
  };
  beforeAll(async () => {
    Object.assign(handle, await createTestDatabase(inject("integration")));
  });
  afterAll(() => handle.drop());
  return handle;
}
