// The runtime role (nido_app) can read and write app data, but can't change the schema or the audit trail.
import { useTestDatabase } from "@nido/testkit/integration";
import pg from "pg";
import { describe, expect, it } from "vitest";

async function sqlState(url: string, statement: string): Promise<string | null> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(statement);
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  } finally {
    await client.end();
  }
}

const PERMISSION_DENIED = "42501";
const MUST_BE_OWNER = "42501";

describe("runtime role nido_app", () => {
  const db = useTestDatabase();

  it("connects as nido_app, not as the owner", async () => {
    const client = new pg.Client({ connectionString: db.appUrl });
    await client.connect();
    const { rows } = await client.query<{ user: string; superuser: string }>(
      "select current_user as user, current_setting('is_superuser') as superuser",
    );
    await client.end();
    expect(rows[0]).toEqual({ user: "nido_app", superuser: "off" });
  });

  it("owns none of the schema: migrations ran as the owner role", async () => {
    const client = new pg.Client({ connectionString: db.url });
    await client.connect();
    const { rows } = await client.query<{ owner: string }>(
      `select distinct pg_get_userbyid(c.relowner) as owner from pg_class c
         join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('app', 'audit', 'telemetry')`,
    );
    await client.end();
    expect(rows.map((r) => r.owner)).not.toContain("nido_app");
  });

  it.each([
    ["create a table", "create table app.sneaky (id int)"],
    ["create a schema", "create schema sneaky"],
    ["create a table in public", "create table public.sneaky (id int)"],
  ])("can't %s", async (_, statement) => {
    expect(await sqlState(db.appUrl, statement)).toBe(PERMISSION_DENIED);
  });

  it.each([
    ["alter a table", "alter table app.page add column sneaky int"],
    ["drop a table", "drop table app.page"],
    ["drop the audit trigger", "drop trigger audit on app.page"],
  ])("can't %s", async (_, statement) => {
    expect(await sqlState(db.appUrl, statement)).toBe(MUST_BE_OWNER);
  });

  it.each([
    ["insert into", "insert into audit.change (table_name, row_pk, op) values ('x', '{}', 'I')"],
    ["update", "update audit.change set actor_id = null"],
    ["delete from", "delete from audit.change"],
    ["truncate", "truncate audit.change"],
  ])("can't %s audit.change", async (_, statement) => {
    expect(await sqlState(db.appUrl, statement)).toBe(PERMISSION_DENIED);
  });

  it("can read app data and the audit trail", async () => {
    expect(await sqlState(db.appUrl, "select count(*) from app.page")).toBeNull();
    expect(await sqlState(db.appUrl, "select count(*) from audit.change")).toBeNull();
  });
});
