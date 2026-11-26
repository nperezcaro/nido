import { createTestDatabase, migrate, migrationVersions, rollback } from "@nido/testkit/integration";
import pg from "pg";
import { describe, expect, inject, it } from "vitest";

const schemasOf = async (url: string): Promise<string[]> => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ nspname: string }>(
      "select nspname from pg_namespace where nspname in ('app', 'audit', 'telemetry') order by nspname",
    );
    return rows.map((r) => r.nspname);
  } finally {
    await client.end();
  }
};

describe("migration 0001", () => {
  it("is the first migration", () => {
    expect(migrationVersions()[0]).toBe("0001");
  });

  it("applies, rolls back and re-applies on an empty database", async () => {
    const db = await createTestDatabase(inject("integration"), { empty: true });
    try {
      expect(await schemasOf(db.url)).toEqual([]);
      await migrate(db.url);
      expect(await schemasOf(db.url)).toEqual(["app", "audit", "telemetry"]);
      await rollback(db.url);
      expect(await schemasOf(db.url)).toEqual([]);
      await migrate(db.url);
      expect(await schemasOf(db.url)).toEqual(["app", "audit", "telemetry"]);
    } finally {
      await db.drop();
    }
  });
});
