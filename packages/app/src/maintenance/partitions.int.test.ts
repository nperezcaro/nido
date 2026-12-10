// N0-08: partition maintenance as the runtime role, with a fake clock. Each job run emits exactly one wide event.
import { useTestDatabase } from "@nido/testkit/integration";
import { queryRows } from "@nido/testkit/tooling";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Clock, fixedClock } from "../clock.ts";
import { createDatabase, type Database } from "../database.ts";
import { createJobRunner, type Job } from "../jobs/runner.ts";
import { createEventSink } from "../telemetry/sink.ts";
import type { FinishedEvent } from "../telemetry/wide-event.ts";
import {
  auditDefaultPartitionCheck,
  auditPartitions,
  maintenanceJobs,
  telemetryPartitions,
  telemetryRetention,
} from "./partitions.ts";

describe("partition maintenance jobs", () => {
  const testDb = useTestDatabase();
  let db: Database;
  const events: FinishedEvent[] = [];
  const sink = createEventSink({ stdout: (line) => events.push(JSON.parse(line)), flushIntervalMs: 60_000 });

  const tables = async (schema: string, prefix: string) =>
    (
      await queryRows<{ name: string }>(
        testDb.url,
        "select tablename as name from pg_tables where schemaname = $1 and tablename like $2 order by 1",
        [schema, `${prefix}%`],
      )
    ).map((r) => r.name);

  /** Runs one job through pg-boss (as the worker would) and returns the wide event of that run. */
  const runJob = async (job: Job<unknown>, clock: Clock): Promise<FinishedEvent> => {
    const runner = createJobRunner({
      connectionString: testDb.appUrl,
      db,
      sink,
      version: "test",
      jobs: [job],
      clock,
      pollingIntervalSeconds: 0.5,
      registerSchedules: false,
    });
    await runner.start();
    try {
      const jobId = await runner.send(job, {});
      const started = Date.now();
      while (Date.now() - started < 10_000) {
        const runs = events.filter((e) => e.request_id === jobId);
        if (runs.length > 0) {
          expect(runs).toHaveLength(1);
          return runs[0] as FinishedEvent;
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error(`no event for ${job.name}`);
    } finally {
      await runner.stop({ graceMs: 2_000 });
    }
  };

  beforeAll(() => {
    db = createDatabase(testDb.appUrl); // the runtime role, like the worker
  });
  afterAll(async () => {
    await sink.close();
    await db?.destroy();
  });

  it("creates this month's and the next 3 months' audit partitions, as of the clock", async () => {
    const event = await runJob(auditPartitions, fixedClock("2031-01-31T23:00:00Z"));
    expect(event).toMatchObject({
      kind: "job",
      name: "maintenance.audit-partitions",
      outcome: "ok",
      "partitions.created": 4,
    });
    expect(await tables("audit", "change_2031")).toEqual([
      "change_2031_01",
      "change_2031_02",
      "change_2031_03",
      "change_2031_04",
    ]);

    const again = await runJob(auditPartitions, fixedClock("2031-01-31T23:00:00Z"));
    expect(again["partitions.created"]).toBe(0);
  });

  it("creates today's and the next 3 days' telemetry partitions (UTC days)", async () => {
    const event = await runJob(telemetryPartitions, fixedClock("2031-06-15T23:30:00-05:00")); // 2031-06-16 in UTC
    expect(event).toMatchObject({ name: "maintenance.telemetry-partitions", outcome: "ok", "partitions.created": 4 });
    expect(await tables("telemetry", "wide_event_2031_06")).toEqual([
      "wide_event_2031_06_16",
      "wide_event_2031_06_17",
      "wide_event_2031_06_18",
      "wide_event_2031_06_19",
    ]);
  });

  it("drops telemetry partitions older than 30 days", async () => {
    await runJob(telemetryPartitions, fixedClock("2032-01-01T12:00:00Z")); // 2032-01-01 … 01-04
    const event = await runJob(telemetryRetention, fixedClock("2032-02-03T12:00:00Z")); // keep from 2032-01-04
    expect(event).toMatchObject({ name: "maintenance.telemetry-retention", outcome: "ok" });
    expect(event["partitions.dropped"]).toBeGreaterThanOrEqual(3);
    expect(await tables("telemetry", "wide_event_2032_01")).toEqual(["wide_event_2032_01_04"]);
  });

  it("reports ok while the audit default partition is empty", async () => {
    const event = await runJob(auditDefaultPartitionCheck, fixedClock("2031-01-01T00:00:00Z"));
    expect(event).toMatchObject({ name: "maintenance.audit-default-check", outcome: "ok", "audit.default_rows": 0 });
  });

  it("alerts (an error event) when audit rows land in the default partition", async () => {
    await queryRows(
      testDb.url,
      "insert into audit.change (table_name, row_pk, op, at) values ('app.page', '{}', 'U', '2099-01-01T00:00:00Z')",
    );
    const event = await runJob(auditDefaultPartitionCheck, fixedClock("2031-01-01T00:00:00Z"));
    expect(event).toMatchObject({ name: "maintenance.audit-default-check", outcome: "error", "audit.default_rows": 1 });
    expect(event.error?.type).toBe("AuditDefaultPartitionNotEmpty");
  });

  it("schedules each job: audit daily, telemetry partitions hourly, retention daily, default check daily", () => {
    expect(Object.fromEntries(maintenanceJobs.map((j) => [j.name, j.spec.schedule]))).toEqual({
      "maintenance.audit-partitions": "10 3 * * *",
      "maintenance.telemetry-partitions": "5 * * * *",
      "maintenance.telemetry-retention": "20 3 * * *",
      "maintenance.audit-default-check": "30 3 * * *",
    });
  });
});
