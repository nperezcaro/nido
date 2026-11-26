// The database handle use cases receive. Wraps @nido/db's factory so every query is counted on the current
// wide event (`db.queries`, `db.ms`), which is how each request reports its database cost.
import { createDatabase as createPool, type Database, type DatabaseOptions } from "@nido/db";
import { currentEvent } from "./telemetry/wide-event.ts";

export type { Database } from "@nido/db";

export function createDatabase(connectionString: string, options: Omit<DatabaseOptions, "onQuery"> = {}): Database {
  return createPool(connectionString, {
    ...options,
    onQuery: (durationMs) => {
      const evt = currentEvent();
      if (!evt || evt.finished) return;
      evt.inc("db.queries");
      evt.add("db.ms", durationMs);
    },
  });
}
