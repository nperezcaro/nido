import pg from "pg";
import { describe, expect, inject, it } from "vitest";
import { createTestDatabase, useTestDatabase } from "./database.ts";
import { migrationVersions } from "./dbmate.ts";

const query = async <T>(url: string, sql: string): Promise<T[]> => {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql)).rows as T[];
  } finally {
    await client.end();
  }
};

describe("integration harness", () => {
  const db = useTestDatabase();

  it("gives each test file its own database, cloned from the migrated template", async () => {
    const [row] = await query<{ name: string; server: string }>(
      db.url,
      "select current_database() as name, current_setting('server_version') as server",
    );
    expect(row?.name).toBe(db.name);
    expect(row?.name).toMatch(/^test_[0-9a-f]{32}$/);
    expect(row?.server).toMatch(/^18\./);
    const [table] = await query<{ exists: string | null }>(
      db.url,
      "select to_regclass('public.schema_migrations') as exists",
    );
    const applied = table?.exists
      ? (await query<{ version: string }>(db.url, "select version from public.schema_migrations order by version")).map(
          (r) => r.version,
        )
      : [];
    expect(applied).toEqual(migrationVersions());
  });

  it("isolates databases from each other", async () => {
    const other = await createTestDatabase(inject("integration"));
    try {
      await query(db.url, "create table only_here (id int)");
      const found = await query(other.url, "select 1 from pg_tables where tablename = 'only_here'");
      expect(found).toEqual([]);
    } finally {
      await other.drop();
    }
    const gone = await query(db.url, `select 1 from pg_database where datname = '${other.name}'`);
    expect(gone).toEqual([]);
  });

  it("creates a fresh database well under the 2 s budget", async () => {
    // Best of three: the budget is about what a clone costs, not about disk contention from tests running in
    // parallel (e.g. the 96 MiB upload tests). A genuinely slow clone still fails all three.
    const timings: number[] = [];
    for (let i = 0; i < 3; i++) {
      const started = performance.now();
      const fresh = await createTestDatabase(inject("integration"));
      await query(fresh.url, "select 1");
      timings.push(performance.now() - started);
      await fresh.drop();
    }
    expect(Math.min(...timings)).toBeLessThan(2000);
  });

  it("provides a Garage S3 endpoint with the test bucket and key", async () => {
    const { garage } = inject("integration");
    const res = await fetch(`${garage.adminUrl}/v2/GetBucketInfo?globalAlias=${garage.bucket}`, {
      headers: { Authorization: `Bearer ${garage.adminToken}` },
    });
    expect(res.status).toBe(200);
    const bucket = (await res.json()) as { keys: { accessKeyId: string; permissions: { write: boolean } }[] };
    expect(bucket.keys).toContainEqual(
      expect.objectContaining({
        accessKeyId: garage.accessKeyId,
        permissions: expect.objectContaining({ write: true }),
      }),
    );
  });
});
