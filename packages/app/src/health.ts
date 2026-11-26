import type { Database } from "@nido/db";
import { sql } from "kysely";

/** Readiness probe: resolves when Postgres answers a trivial query. */
export async function pingDatabase(db: Database): Promise<void> {
  await sql`select 1`.execute(db);
}
