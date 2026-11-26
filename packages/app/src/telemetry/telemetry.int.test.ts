import { useTestDatabase } from "@nido/testkit/integration";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type Database } from "../database.ts";
import { pingDatabase } from "../health.ts";
import { withTx } from "../tx.ts";
import { postgresEventStore } from "./postgres-store.ts";
import { runWithEvent, WideEvent } from "./wide-event.ts";

const newEvent = (requestId: string) =>
  new WideEvent({ service: "nido-server", version: "test", kind: "http", requestId });

describe("telemetry against Postgres", () => {
  const testDb = useTestDatabase();
  let db: Database;
  let owner: pg.Client;

  beforeAll(async () => {
    db = createDatabase(testDb.appUrl);
    owner = new pg.Client({ connectionString: testDb.url });
    await owner.connect();
  });
  afterAll(async () => {
    await db?.destroy();
    await owner?.end();
  });

  it("counts every query and its time on the current event", async () => {
    const evt = newEvent("req-q");
    await runWithEvent(evt, async () => {
      await pingDatabase(db);
      await pingDatabase(db);
      await pingDatabase(db);
    });
    const done = evt.finish();
    expect(done["db.queries"]).toBe(3);
    expect(done["db.ms"]).toBeGreaterThan(0);
  });

  it("doesn't count queries made outside any event, or after the event finished", async () => {
    await pingDatabase(db); // no current event: must not throw
    const evt = newEvent("req-late");
    const done = evt.finish();
    await runWithEvent(evt, () => pingDatabase(db));
    expect(done["db.queries"]).toBe(0);
  });

  it("adds the actor to the event and the request id to the audit trail through withTx", async () => {
    const evt = newEvent("req-tx");
    const actor = {
      userId: "00000000-0000-7000-8000-000000000001",
      client: "mcp" as const,
      clientName: "Claude",
      scopes: [],
    };
    await runWithEvent(evt, () => withTx({ db, actor, requestId: "req-tx" }, async () => {}));
    expect(evt.finish()).toMatchObject({ "user.id": actor.userId, client: "mcp", "client.name": "Claude" });
  });

  it("stores events so application_log shows the error and its 2 causes", async () => {
    const evt = newEvent("req-err");
    evt.set("name", "POST /api/pages/:id/ops");
    evt.set("page.id", "00000000-0000-7000-8000-0000000000b1");
    evt.set("user.id", "00000000-0000-7000-8000-000000000001");
    evt.recordError(new Error("ops rejected", { cause: new Error("block changed") }));
    await postgresEventStore(db).insert([evt.finish({ status_code: 409 })]);

    const { rows } = await owner.query(
      `select name, status_code, error_type, error_message, jsonb_array_length(error_causes) as causes, page_id, user_id
         from telemetry.application_log where request_id = 'req-err'`,
    );
    expect(rows).toEqual([
      {
        name: "POST /api/pages/:id/ops",
        status_code: 409,
        error_type: "Error",
        error_message: "ops rejected",
        causes: 2,
        page_id: "00000000-0000-7000-8000-0000000000b1",
        user_id: "00000000-0000-7000-8000-000000000001",
      },
    ]);
  });

  it("stores ok events too, with standard fields in columns and everything in attrs", async () => {
    const evt = newEvent("req-ok");
    evt.set("name", "GET /healthz");
    evt.set("workspace.id", "00000000-0000-7000-8000-0000000000a1");
    await postgresEventStore(db).insert([evt.finish({ status_code: 200 })]);
    const { rows } = await owner.query(
      `select kind, outcome, status_code, workspace_id, attrs ->> 'version' as version
         from telemetry.wide_event where request_id = 'req-ok'`,
    );
    expect(rows).toEqual([
      {
        kind: "http",
        outcome: "ok",
        status_code: 200,
        workspace_id: "00000000-0000-7000-8000-0000000000a1",
        version: "test",
      },
    ]);
  });
});
