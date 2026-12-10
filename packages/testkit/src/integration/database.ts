// A fresh database per test file, cloned from the migrated template (cheap: a file copy inside Postgres).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, inject } from "vitest";
import type { IntegrationEnv } from "./env.ts";
import { adminQuery, appUrl, databaseUrl } from "./postgres.ts";

export interface TestDatabase {
  name: string;
  /** Superuser (owner) connection string for this database: fixtures, assertions, DDL. */
  url: string;
  /** Runtime connection string (`nido_app`), what the server uses. */
  appUrl: string;
  drop(): Promise<void>;
}

export interface CreateOptions {
  /** Start from an empty database instead of the migrated template (for migration tests). */
  empty?: boolean;
}

export async function createTestDatabase(env: IntegrationEnv, options: CreateOptions = {}): Promise<TestDatabase> {
  const { adminUrl, templateDatabase } = env.postgres;
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const template = options.empty ? "template0" : templateDatabase;
  await adminQuery(adminUrl, `create database "${name}" template "${template}"`);
  return {
    name,
    url: databaseUrl(adminUrl, name),
    appUrl: appUrl(databaseUrl(adminUrl, name)),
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
    appUrl: "",
    drop: async () => {},
  };
  beforeAll(async () => {
    Object.assign(handle, await createTestDatabase(inject("integration")));
  });
  afterAll(() => handle.drop());
  return handle;
}
