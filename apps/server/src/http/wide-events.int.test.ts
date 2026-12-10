// N0-10 acceptance against a real Postgres: query counting + Server-Timing, request id into withTx, and a sink whose
// database is down.
import {
  createDatabase,
  createEventSink,
  createWorkspace,
  currentEvent,
  type Database,
  type FinishedEvent,
  pingDatabase,
  postgresEventStore,
} from "@nido/app";
import { useTestDatabase } from "@nido/testkit/integration";
import { queryRows, startTcpProxy } from "@nido/testkit/tooling";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { createReadiness } from "./readiness.ts";

const NICO = "00000000-0000-7000-8000-000000000001";

describe("wide events with a real database", () => {
  const testDb = useTestDatabase();
  let db: Database;
  const lines: FinishedEvent[] = [];
  const sink = createEventSink({ stdout: (line) => lines.push(JSON.parse(line)), flushIntervalMs: 60_000 });

  const appWith = (eventSink = sink) => {
    const app = createApp({ version: "test", readiness: createReadiness([]), sink: eventSink });
    app.get("/three-queries", async (c) => {
      await pingDatabase(db);
      await pingDatabase(db);
      await pingDatabase(db);
      return c.text("ok");
    });
    app.post("/workspaces/:id", async (c) => {
      const requestId = currentEvent()?.requestId ?? "";
      const actor = { userId: NICO, client: "web" as const, scopes: [] };
      return c.json(await createWorkspace({ db, actor, requestId }, { id: c.req.param("id"), name: "Casa" }));
    });
    return app;
  };

  beforeAll(async () => {
    db = createDatabase(testDb.appUrl);
    await queryRows(
      testDb.url,
      "insert into app.user_account (id, oidc_subject, email, display_name) values ($1, 'sub-n', 'n@example.com', 'Nicolás')",
      [NICO],
    );
  });
  afterAll(async () => {
    await sink.close();
    await db?.destroy();
  });

  it("reports db.queries = 3 for a request that runs 3 queries, and a Server-Timing header with db and total", async () => {
    const res = await appWith().request("/three-queries");
    expect(res.status).toBe(200);
    const event = lines.at(-1);
    expect(event).toMatchObject({ name: "GET /three-queries", "db.queries": 3 });
    expect(Number(event?.["db.ms"])).toBeGreaterThan(0);
    const timing = res.headers.get("server-timing") ?? "";
    expect(timing).toMatch(/db;dur=\d+\.\d/);
    expect(timing).toMatch(/total;dur=\d+\.\d/);
  });

  it("carries the request id from X-Request-Id through withTx into the audit trail and the event", async () => {
    const res = await appWith().request("/workspaces/01937b2e-0000-7000-8000-000000000b01", {
      method: "POST",
      headers: { "X-Request-Id": "req-end-to-end-1" },
    });
    expect(res.status).toBe(200);
    const audit = await queryRows<{ request_id: string; client: string; actor_id: string }>(
      testDb.url,
      "select distinct request_id, client, actor_id from audit.change where request_id = 'req-end-to-end-1'",
    );
    expect(audit).toEqual([{ request_id: "req-end-to-end-1", client: "web", actor_id: NICO }]);
    expect(lines.at(-1)).toMatchObject({ request_id: "req-end-to-end-1", "user.id": NICO, client: "web" });
  });

  it("still answers when the sink's database is down, and the next event reports telemetry.dropped", async () => {
    const target = new URL(testDb.appUrl);
    const proxy = await startTcpProxy(target.hostname, Number(target.port));
    const telemetryDb = createDatabase(proxy.url(testDb.appUrl));
    const out: FinishedEvent[] = [];
    const downSink = createEventSink({
      stdout: (line) => out.push(JSON.parse(line)),
      store: postgresEventStore(telemetryDb),
      flushIntervalMs: 60_000,
    });
    try {
      await proxy.stop();
      const res = await appWith(downSink).request("/three-queries");
      expect(res.status).toBe(200);
      await downSink.flush();

      await appWith(downSink).request("/three-queries");
      expect(out.at(-1)?.["telemetry.dropped"]).toBeGreaterThan(0);
    } finally {
      await downSink.close();
      await telemetryDb.destroy().catch(() => {});
    }
  });
});
