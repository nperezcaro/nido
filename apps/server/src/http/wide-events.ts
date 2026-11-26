// One wide event per HTTP request (architecture.md §6.1). The event is current for the whole request, so use cases
// and the database layer add to it; it is written to the sink once, after the response is ready, whatever happened.
import { randomUUID } from "node:crypto";
import { currentEvent, type EventSink, runWithEvent, WideEvent } from "@nido/app";
import type { Context, ErrorHandler, MiddlewareHandler } from "hono";
import { matchedRoutes } from "hono/route";

// Accept an upstream id (e.g. from Cloudflare or a client) only if it is short and plain.
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

export function wideEvents(options: { sink: EventSink; version: string; service?: string }): MiddlewareHandler {
  const service = options.service ?? "nido-server";
  return async (c, next) => {
    const incoming = c.req.header("x-request-id");
    const requestId = incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID();
    const evt = new WideEvent({ service, version: options.version, kind: "http", requestId });

    await runWithEvent(evt, next);

    if (c.error) evt.recordError(c.error);
    evt.set("name", `${c.req.method} ${routeTemplate(c)}`);
    const dbMs = Number(evt.get("db.ms") ?? 0);
    c.header("X-Request-Id", requestId);
    c.header("Server-Timing", `db;dur=${dbMs.toFixed(1)}, total;dur=${evt.elapsedMs().toFixed(1)}`);
    const status = c.res.status;
    options.sink.write(evt.finish({ status_code: status, outcome: c.error || status >= 500 ? "error" : "ok" }));
  };
}

/** Unexpected errors: a generic 500 that carries the request id, so a report can be matched to its event. */
export const handleErrors: ErrorHandler = (_error, c) =>
  c.json({ error: "internal", request_id: currentEvent()?.requestId ?? null }, 500);

function routeTemplate(c: Context): string {
  const handlers = matchedRoutes(c).filter((route) => route.method !== "ALL");
  return handlers.at(-1)?.path ?? "(unmatched)";
}
