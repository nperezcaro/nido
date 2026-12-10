import { createTestDatabase, useTestDatabase } from "@nido/testkit/integration";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from "vitest";
import { z } from "zod";
import { createDatabase, type Database } from "../database.ts";
import { pingDatabase } from "../health.ts";
import { createEventSink } from "../telemetry/sink.ts";
import type { FinishedEvent } from "../telemetry/wide-event.ts";
import { createJobRunner, defineJob, type JobRunner } from "./runner.ts";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("job runner (pg-boss)", () => {
  const testDb = useTestDatabase();
  let db: Database;
  let runner: JobRunner | undefined;
  const events: FinishedEvent[] = [];
  const sink = createEventSink({ stdout: (line) => events.push(JSON.parse(line)), flushIntervalMs: 60_000 });
  const waitForEvent = async (predicate: (e: FinishedEvent) => boolean, timeoutMs = 10_000) => {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const found = events.find(predicate);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("no matching event");
  };

  const runnerWith = (jobs: Parameters<typeof createJobRunner>[0]["jobs"]) =>
    createJobRunner({ connectionString: testDb.appUrl, db, sink, version: "test", jobs, pollingIntervalSeconds: 0.5 });

  beforeAll(() => {
    db = createDatabase(testDb.appUrl);
  });
  afterEach(async () => {
    await runner?.stop({ graceMs: 2_000 });
    runner = undefined;
  });
  afterAll(async () => {
    await sink.close();
    await db?.destroy();
  });

  it("runs a job end to end and emits one wide event for the run", async () => {
    const seen = deferred<number>();
    const echo = defineJob({
      name: "test.echo",
      data: z.object({ n: z.number() }),
      async run(ctx, data) {
        await pingDatabase(ctx.db);
        seen.resolve(data.n);
      },
    });
    runner = runnerWith([echo]);
    await runner.start();
    const jobId = await runner.send(echo, { n: 7 });

    expect(await seen.promise).toBe(7);
    const event = await waitForEvent((e) => e.request_id === jobId);
    expect(event).toMatchObject({
      kind: "job",
      name: "test.echo",
      outcome: "ok",
      "job.id": jobId,
      "job.retry": 0,
      "db.queries": 1,
    });
    expect(events.filter((e) => e.request_id === jobId)).toHaveLength(1);
  });

  it("records a failing run as an error event", async () => {
    const broken = defineJob({
      name: "test.broken",
      data: z.object({}),
      retryLimit: 0,
      async run() {
        throw new Error("job failed", { cause: new Error("root cause") });
      },
    });
    runner = runnerWith([broken]);
    await runner.start();
    const jobId = await runner.send(broken, {});
    const event = await waitForEvent((e) => e.request_id === jobId);
    expect(event).toMatchObject({ kind: "job", name: "test.broken", outcome: "error" });
    expect(event.error?.causes.map((c) => c.message)).toEqual(["root cause", "job failed"]);
  });

  it("validates job data when sending", async () => {
    const typed = defineJob({ name: "test.typed", data: z.object({ id: z.uuid() }), async run() {} });
    runner = runnerWith([typed]);
    await runner.start();
    await expect(runner.send(typed, { id: "not-a-uuid" })).rejects.toThrow();
  });

  it("lets a running job finish when stopped gracefully", async () => {
    const started = deferred();
    let finished = false;
    const slow = defineJob({
      name: "test.slow",
      data: z.object({}),
      async run() {
        started.resolve();
        await new Promise((r) => setTimeout(r, 300));
        finished = true;
      },
    });
    const local = runnerWith([slow]);
    await local.start();
    const jobId = await local.send(slow, {});
    await started.promise;
    await local.stop({ graceMs: 5_000 });
    expect(finished).toBe(true);
    expect(events.filter((e) => e.request_id === jobId)).toHaveLength(1);
  });

  it("can't start on a database without the pg-boss migration", async () => {
    const bare = await createTestDatabase(inject("integration"), { empty: true });
    try {
      const orphan = createJobRunner({ connectionString: bare.appUrl, db, sink, version: "test", jobs: [] });
      await expect(orphan.start()).rejects.toThrow(/pg-boss is not installed/);
      await orphan.stop({ graceMs: 100 });
    } finally {
      await bare.drop();
    }
  });
});
