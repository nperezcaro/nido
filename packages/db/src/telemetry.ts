import type { Insertable } from "kysely";
import type { Database } from "./index.ts";
import type { TelemetryWideEvent } from "./schema.generated.ts";

export type WideEventRow = Insertable<TelemetryWideEvent>;

/** Inserts a batch of wide events into the daily-partitioned telemetry.wide_event (one statement). */
export async function insertWideEvents(db: Database, rows: WideEventRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insertInto("telemetry.wide_event").values(rows).execute();
}
