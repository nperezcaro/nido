import type { Database, DB } from "@nido/db";
import { sql, type Transaction } from "kysely";
import type { Actor } from "./actor.ts";
import { currentEvent } from "./telemetry/wide-event.ts";

/** Everything a use case needs from its caller. */
export interface UseCaseContext {
  db: Database;
  actor: Actor;
  requestId: string;
}

/**
 * Runs `fn` in one transaction attributed to the actor: sets `nido.actor_id`, `nido.request_id` and `nido.client`
 * for that transaction only (SET LOCAL semantics), which the audit trigger records on every change.
 */
export function withTx<T>(ctx: UseCaseContext, fn: (trx: Transaction<DB>) => Promise<T>): Promise<T> {
  const evt = currentEvent();
  if (ctx.actor.userId) evt?.set("user.id", ctx.actor.userId); // the system actor (jobs) has no user
  evt?.set("client", ctx.actor.client);
  if (ctx.actor.clientName) evt?.set("client.name", ctx.actor.clientName);
  return ctx.db.transaction().execute(async (trx) => {
    await sql`select set_config('nido.actor_id', ${ctx.actor.userId}, true),
                     set_config('nido.request_id', ${ctx.requestId}, true),
                     set_config('nido.client', ${ctx.actor.client}, true)`.execute(trx);
    return fn(trx);
  });
}
