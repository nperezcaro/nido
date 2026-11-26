// Partition maintenance (N0-08, data-model.md): keep audit (monthly) and telemetry (daily) partitions ahead of
// time, drop telemetry older than 30 days, and alert when audit rows fall into the default partition. The SQL
// functions run with the owner's rights (migration 0003); the jobs pass the clock's time.
import { sql } from "kysely";
import { z } from "zod";
import type { Database } from "../database.ts";
import { defineJob } from "../jobs/runner.ts";
import { currentEvent } from "../telemetry/wide-event.ts";

/** Audit rows outside every monthly partition: a partition is missing (the daily job didn't run in time). */
export class AuditDefaultPartitionNotEmpty extends Error {
  override readonly name = "AuditDefaultPartitionNotEmpty";
}

const noData = z.object({});

async function count(db: Database, query: ReturnType<typeof sql<{ n: number }>>): Promise<number> {
  const { rows } = await query.execute(db);
  return Number(rows[0]?.n ?? 0);
}

export const auditPartitions = defineJob({
  name: "maintenance.audit-partitions",
  data: noData,
  schedule: "10 3 * * *", // daily 03:10 UTC
  retryLimit: 3,
  async run(ctx) {
    const created = await count(ctx.db, sql<{ n: number }>`select audit.ensure_partitions(3, ${ctx.clock.now()}) as n`);
    currentEvent()?.set("partitions.created", created);
  },
});

export const telemetryPartitions = defineJob({
  name: "maintenance.telemetry-partitions",
  data: noData,
  schedule: "5 * * * *", // hourly at :05
  retryLimit: 3,
  async run(ctx) {
    const created = await count(
      ctx.db,
      sql<{ n: number }>`select telemetry.ensure_partitions(3, ${ctx.clock.now()}) as n`,
    );
    currentEvent()?.set("partitions.created", created);
  },
});

export const telemetryRetention = defineJob({
  name: "maintenance.telemetry-retention",
  data: noData,
  schedule: "20 3 * * *", // daily 03:20 UTC
  retryLimit: 3,
  async run(ctx) {
    const dropped = await count(
      ctx.db,
      sql<{ n: number }>`select telemetry.drop_partitions_older_than('30 days', ${ctx.clock.now()}) as n`,
    );
    currentEvent()?.set("partitions.dropped", dropped);
  },
});

export const auditDefaultPartitionCheck = defineJob({
  name: "maintenance.audit-default-check",
  data: noData,
  schedule: "30 3 * * *", // daily 03:30 UTC, after the audit partitions job
  async run(ctx) {
    const rows = await count(ctx.db, sql<{ n: number }>`select count(*)::int as n from audit.change_default`);
    const evt = currentEvent();
    evt?.set("audit.default_rows", rows);
    // An error event (the error digest pushes it to ntfy), not a thrown error: retrying wouldn't help.
    if (rows > 0) {
      evt?.recordError(
        new AuditDefaultPartitionNotEmpty(`${rows} audit rows in audit.change_default: a monthly partition is missing`),
      );
    }
  },
});

export const maintenanceJobs = [auditPartitions, telemetryPartitions, telemetryRetention, auditDefaultPartitionCheck];
