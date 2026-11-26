// Where finished wide events go: one JSON line on stdout right away, then a batched insert into
// telemetry.wide_event. Logging never fails a request: if the store is down, events are dropped and the next event
// carries `telemetry.dropped` with how many were lost.
import type { FinishedEvent } from "./wide-event.ts";

export interface EventStore {
  insert(events: FinishedEvent[]): Promise<void>;
}

export interface EventSink {
  write(event: FinishedEvent): void;
  /** Stores everything queued so far (also runs on a timer). */
  flush(): Promise<void>;
  /** Stops the timer and stores what is left. */
  close(): Promise<void>;
}

export interface EventSinkOptions {
  stdout?: (line: string) => void;
  store?: EventStore;
  flushIntervalMs?: number;
  maxBatch?: number;
  /** Events waiting beyond this are dropped (and counted) instead of growing memory while the store is down. */
  maxQueue?: number;
}

export function createEventSink(options: EventSinkOptions = {}): EventSink {
  const stdout = options.stdout ?? ((line: string) => process.stdout.write(line));
  const maxBatch = options.maxBatch ?? 200;
  const maxQueue = options.maxQueue ?? 10_000;
  const queue: FinishedEvent[] = [];
  let dropped = 0;
  let flushing: Promise<void> | undefined;

  const flushOnce = async (): Promise<void> => {
    const store = options.store;
    if (!store) {
      queue.length = 0;
      return;
    }
    while (queue.length > 0) {
      const batch = queue.splice(0, maxBatch);
      try {
        await store.insert(batch);
      } catch {
        dropped += batch.length;
      }
    }
  };

  const flush = (): Promise<void> => {
    flushing ??= flushOnce().finally(() => {
      flushing = undefined;
    });
    return flushing;
  };

  const timer = setInterval(() => void flush(), options.flushIntervalMs ?? 2_000);
  timer.unref();

  return {
    write(event) {
      const record = dropped > 0 ? { ...event, "telemetry.dropped": dropped } : event;
      stdout(`${JSON.stringify(record)}\n`);
      if (queue.length >= maxQueue) {
        dropped += 1; // keep counting until an event that carries the count actually gets queued
        return;
      }
      dropped = 0;
      queue.push(record);
      if (queue.length >= maxBatch) void flush();
    },
    flush,
    async close() {
      clearInterval(timer);
      await flush();
    },
  };
}
