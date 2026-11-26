// SQL migrations (dbmate), Kysely types generated from them, and the connection factory.
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import type { DB } from "./schema.generated.ts";

export type { DB } from "./schema.generated.ts";
export type Database = Kysely<DB>;

export interface DatabaseOptions {
  /** Pool size (default 10). */
  maxConnections?: number;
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
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
