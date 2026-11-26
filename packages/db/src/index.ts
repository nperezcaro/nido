// SQL migrations (dbmate), Kysely types generated from them, and the connection factory.
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "./schema.generated.ts";

export type { DB } from "./schema.generated.ts";
export type Database = Kysely<DB>;

export interface DatabaseOptions {
  /** Pool size (default 10). */
  maxConnections?: number;
  /**
   * Called when a pooled connection fails outside a query (e.g. Postgres restarts), whether idle or checked out.
   * Without a handler pg's "error" event would crash the process; the pool drops the broken connection and
   * readiness reports the outage.
   */
  onConnectionError?: (error: Error) => void;
  /** Called after every query (also failed ones) with its duration, for `db.ms` / `db.queries` on wide events. */
  onQuery?: (durationMs: number) => void;
}

/**
 * A Kysely instance over a pg pool. Connect as the runtime role (`nido_app`), never the owner.
 * Unqualified table names resolve to the `app` schema; other schemas are written out (`audit.change`).
 */
export function createDatabase(connectionString: string, options: DatabaseOptions = {}): Database {
  const pool = new pg.Pool({
    connectionString,
    max: options.maxConnections ?? 10,
    options: "-c search_path=app,public",
  });
  const onError = options.onConnectionError ?? (() => {});
  // Idle clients: the pool re-emits their errors here.
  pool.on("error", onError);
  // Checked-out clients (e.g. inside a transaction) emit "error" on themselves when the socket drops; without a
  // listener that is an unhandled error that kills the process. The pending query still rejects normally.
  pool.on("connect", (client) => client.on("error", onError));
  const onQuery = options.onQuery;
  return new Kysely<DB>({
    dialect: new PostgresDialect({ pool }),
    ...(onQuery ? { log: (event) => onQuery(event.queryDurationMillis) } : {}),
  });
}

export { insertWideEvents, type WideEventRow } from "./telemetry.ts";
