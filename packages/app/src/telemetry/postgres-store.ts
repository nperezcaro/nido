// Stores finished wide events in telemetry.wide_event: standard fields in columns (for indexes and the
// application_log view), the whole event in `attrs`.
import { type Database, insertWideEvents, type WideEventRow } from "@nido/db";
import type { EventStore } from "./sink.ts";
import type { FinishedEvent } from "./wide-event.ts";

const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): string | null => (typeof value === "string" && UUID.test(value) ? value : null);

export function toRow(event: FinishedEvent): WideEventRow {
  return {
    ts: event.ts,
    service: event.service,
    kind: event.kind,
    name: event.name,
    request_id: text(event.request_id),
    user_id: uuid(event["user.id"]),
    workspace_id: uuid(event["workspace.id"]),
    outcome: event.outcome,
    status_code: event.status_code ?? null,
    duration_ms: event.duration_ms,
    error_type: event.error?.type ?? null,
    error_message: event.error?.message ?? null,
    attrs: JSON.stringify(event),
  };
}

export function postgresEventStore(db: Database): EventStore {
  return { insert: (events) => insertWideEvents(db, events.map(toRow)) };
}
