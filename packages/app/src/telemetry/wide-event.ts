// Wide events (ADR-007, architecture.md §6.1): one rich event per request / job run / sync run. Code adds fields as
// it learns them; the event is emitted once, when the unit of work ends. The current event travels with the async
// context, so use cases and the database layer can add to it without passing it around.
import { AsyncLocalStorage } from "node:async_hooks";

export type EventKind = "http" | "job" | "sync" | "client" | "mcp";

export interface SerializedError {
  type: string;
  message: string;
  code?: string;
  stack?: string;
  /** The whole chain, root cause first (inner → outer); the last entry is the error itself. */
  causes: { type: string; message: string; code?: string }[];
}

/** The emitted record: standard fields plus whatever code added (`page.id`, `db.ms`, …). */
export interface FinishedEvent {
  ts: string;
  service: string;
  version: string;
  kind: EventKind;
  name: string;
  request_id?: string;
  outcome: "ok" | "error";
  duration_ms: number;
  status_code?: number;
  error?: SerializedError;
  [field: string]: unknown;
}

const MAX_CAUSES = 10;

export class WideEvent {
  readonly requestId: string | undefined;
  private readonly startedAt = performance.now();
  private readonly ts = new Date().toISOString();
  private readonly base: { service: string; version: string; kind: EventKind };
  private readonly fields: Record<string, unknown> = { name: "unknown", "db.queries": 0, "db.ms": 0 };
  private error: SerializedError | undefined;
  private done: FinishedEvent | undefined;

  constructor(init: { service: string; version: string; kind: EventKind; requestId?: string }) {
    this.base = { service: init.service, version: init.version, kind: init.kind };
    this.requestId = init.requestId;
  }

  get finished(): boolean {
    return this.done !== undefined;
  }

  set(key: string, value: unknown): void {
    if (!this.done) this.fields[key] = value;
  }

  get(key: string): unknown {
    return this.fields[key];
  }

  /** Adds to a numeric field (counts and durations). */
  add(key: string, amount: number): void {
    if (this.done) return;
    const current = this.fields[key];
    this.fields[key] = (typeof current === "number" ? current : 0) + amount;
  }

  inc(key: string, by = 1): void {
    this.add(key, by);
  }

  /** Starts a timer; calling the returned function adds the elapsed milliseconds to `key`. */
  time(key: string): () => void {
    const started = performance.now();
    return () => this.add(key, performance.now() - started);
  }

  recordError(error: unknown): void {
    if (!this.done) this.error = serializeError(error);
  }

  /** Elapsed milliseconds since the event started (for headers set before finishing). */
  elapsedMs(): number {
    return performance.now() - this.startedAt;
  }

  /** Freezes the event. Later calls return the same record. */
  finish(extra: { status_code?: number; outcome?: "ok" | "error" } = {}): FinishedEvent {
    if (this.done) return this.done;
    const outcome = extra.outcome ?? (this.error ? "error" : "ok");
    const { name, ...fields } = this.fields;
    // Standard fields first so log lines read the same way every time; then what code added; the error last.
    this.done = {
      ts: this.ts,
      ...this.base,
      name: String(name),
      ...(this.requestId ? { request_id: this.requestId } : {}),
      outcome,
      ...(extra.status_code !== undefined ? { status_code: extra.status_code } : {}),
      duration_ms: Math.round(this.elapsedMs()),
      ...fields,
      ...(this.error ? { error: this.error } : {}),
    };
    return this.done;
  }
}

const storage = new AsyncLocalStorage<WideEvent>();

export function runWithEvent<T>(event: WideEvent, fn: () => T): T {
  return storage.run(event, fn);
}

/** The event of the request / job being handled, if any. */
export function currentEvent(): WideEvent | undefined {
  return storage.getStore();
}

export function serializeError(error: unknown): SerializedError {
  const chain: { type: string; message: string; code?: string }[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current !== undefined && current !== null && !seen.has(current) && chain.length < MAX_CAUSES) {
    seen.add(current);
    chain.push(describe(current));
    current = current instanceof Error ? current.cause : undefined;
  }
  const outer = chain[0] ?? describe(error);
  return {
    ...outer,
    ...(error instanceof Error && error.stack ? { stack: error.stack } : {}),
    causes: chain.reverse(),
  };
}

function describe(value: unknown): { type: string; message: string; code?: string } {
  if (!(value instanceof Error)) return { type: "NonError", message: String(value) };
  const type = value.name !== "Error" ? value.name : value.constructor.name;
  const code = (value as { code?: unknown }).code;
  return { type, message: value.message, ...(typeof code === "string" ? { code } : {}) };
}
