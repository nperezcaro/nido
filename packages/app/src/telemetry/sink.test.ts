import { describe, expect, it } from "vitest";
import { createEventSink, type EventStore } from "./sink.ts";
import { WideEvent } from "./wide-event.ts";

const event = (name: string) => {
  const evt = new WideEvent({ service: "nido-server", version: "v", kind: "http", requestId: name });
  evt.set("name", name);
  return evt.finish({ status_code: 200 });
};

function memoryStore(): EventStore & { batches: string[][]; failing: boolean } {
  const store = {
    batches: [] as string[][],
    failing: false,
    async insert(events: { name: unknown }[]) {
      if (store.failing) throw new Error("database is down");
      store.batches.push(events.map((e) => String(e.name)));
    },
  };
  return store;
}

describe("createEventSink", () => {
  it("writes each event as one JSON line straight away", () => {
    const lines: string[] = [];
    const sink = createEventSink({ stdout: (l) => lines.push(l) });
    sink.write(event("a"));
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({ name: "a", outcome: "ok" });
    expect(lines[0]?.endsWith("\n")).toBe(true);
  });

  it("stores events in batches", async () => {
    const store = memoryStore();
    const sink = createEventSink({ stdout: () => {}, store, maxBatch: 2 });
    sink.write(event("a"));
    sink.write(event("b"));
    sink.write(event("c"));
    await sink.flush();
    expect(store.batches).toEqual([["a", "b"], ["c"]]);
  });

  it("never fails the caller when the store is down, and reports the dropped count on the next event", async () => {
    const lines: string[] = [];
    const store = memoryStore();
    const sink = createEventSink({ stdout: (l) => lines.push(l), store });
    store.failing = true;
    expect(() => sink.write(event("lost-1"))).not.toThrow();
    sink.write(event("lost-2"));
    await sink.flush();

    store.failing = false;
    sink.write(event("next"));
    await sink.flush();
    expect(JSON.parse(lines.at(-1) ?? "")).toMatchObject({ name: "next", "telemetry.dropped": 2 });
    expect(store.batches).toEqual([["next"]]);

    sink.write(event("after"));
    expect(JSON.parse(lines.at(-1) ?? "")["telemetry.dropped"]).toBeUndefined();
  });

  it("drops (and counts) events beyond the queue limit instead of growing without bound", async () => {
    const lines: string[] = [];
    const store = memoryStore();
    const sink = createEventSink({ stdout: (l) => lines.push(l), store, maxQueue: 2, maxBatch: 100 });
    for (const name of ["a", "b", "c", "d"]) sink.write(event(name));
    await sink.flush();
    sink.write(event("e"));
    expect(JSON.parse(lines.at(-1) ?? "")["telemetry.dropped"]).toBe(2);
  });

  it("flushes what is left on close", async () => {
    const store = memoryStore();
    const sink = createEventSink({ stdout: () => {}, store, flushIntervalMs: 60_000 });
    sink.write(event("a"));
    await sink.close();
    expect(store.batches).toEqual([["a"]]);
  });
});
