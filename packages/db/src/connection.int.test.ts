// A lost connection must surface as a rejected query, never as an unhandled "error" event that kills the process
// (pg emits "error" on clients whose socket drops; the pool only handles that for idle clients).
import { useTestDatabase } from "@nido/testkit/integration";
import { startTcpProxy } from "@nido/testkit/tooling";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";
import { createDatabase } from "./index.ts";

describe("createDatabase when Postgres goes away", () => {
  const testDb = useTestDatabase();

  it("rejects the transaction that held the connection, without an unhandled error", async () => {
    const target = new URL(testDb.appUrl);
    const proxy = await startTcpProxy(target.hostname, Number(target.port));
    const db = createDatabase(proxy.url(testDb.appUrl), { maxConnections: 1 });
    try {
      const tx = db.transaction().execute(async (trx) => {
        await sql`select 1`.execute(trx);
        await proxy.stop(); // the connection drops while this transaction has it checked out
        await new Promise((resolve) => setTimeout(resolve, 100));
        await sql`select 1`.execute(trx);
      });
      await expect(tx).rejects.toThrow();
    } finally {
      await db.destroy().catch(() => {}); // the pool may already be broken; destroying it must not throw here
    }
  });
});
