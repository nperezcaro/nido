// The schema test suite written during planning (docs/data-model.md), run verbatim against migration 0001 on
// Postgres 18: fixtures first, then one `it` per assertion group (T1…T18), in order, on a single connection
// because later groups build on earlier ones and use session state (`set role`).
import { readFileSync } from "node:fs";
import { useTestDatabase } from "@nido/testkit/integration";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { splitAssertionGroups } from "./assertion-groups.ts";

const script = readFileSync(new URL("../test/schema-assertions.sql", import.meta.url), "utf8");
const { setup, groups } = splitAssertionGroups(script);

describe("schema 0001", () => {
  const db = useTestDatabase();
  let client: pg.Client;

  beforeAll(async () => {
    client = new pg.Client({ connectionString: db.url });
    await client.connect();
    await client.query(setup);
  });
  afterAll(() => client?.end());

  it("has the 66 assertions of the planning suite", () => {
    const assertions = groups.reduce((n, g) => n + g.assertions, 0);
    expect(groups.map((g) => g.id)).toEqual(Array.from({ length: 18 }, (_, i) => `T${i + 1}`));
    expect(assertions).toBe(66);
  });

  for (const group of groups) {
    it(`${group.id} ${group.title}`, async () => {
      await client.query(group.sql);
    });
  }
});
