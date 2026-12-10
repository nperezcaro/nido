import { createTestDatabase, migrate, migrationVersions, rollback } from "@nido/testkit/integration";
import pg from "pg";
import { describe, expect, inject, it } from "vitest";

const schemasOf = async (url: string): Promise<string[]> => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ nspname: string }>(
      "select nspname from pg_namespace where nspname in ('app', 'audit', 'pgboss', 'telemetry') order by nspname",
    );
    return rows.map((r) => r.nspname);
  } finally {
    await client.end();
  }
};

describe("migrations", () => {
  it("start with 0001 (data model) and 0002 (pg-boss)", () => {
    expect(migrationVersions().slice(0, 2)).toEqual(["0001", "0002"]);
  });

  it("apply, roll back one by one and re-apply on an empty database", async () => {
    const db = await createTestDatabase(inject("integration"), { empty: true });
    try {
      expect(await schemasOf(db.url)).toEqual([]);
      await migrate(db.url);
      expect(await schemasOf(db.url)).toEqual(["app", "audit", "pgboss", "telemetry"]);
      for (let i = migrationVersions().length; i > 0; i--) await rollback(db.url);
      expect(await schemasOf(db.url)).toEqual([]);
      await migrate(db.url);
      expect(await schemasOf(db.url)).toEqual(["app", "audit", "pgboss", "telemetry"]);
    } finally {
      await db.drop();
    }
  });
});
