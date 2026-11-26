import { describe, expect, it } from "vitest";
import { currentEvent, runWithEvent, serializeError, WideEvent } from "./wide-event.ts";

const newEvent = () => new WideEvent({ service: "nido-server", version: "abc123", kind: "http", requestId: "req-1" });

describe("WideEvent", () => {
  it("collects fields as code learns them and finishes into one flat record", () => {
    const evt = newEvent();
    evt.set("name", "GET /pages/:id");
    evt.set("page.id", "p1");
    evt.inc("ops.count");
    evt.inc("ops.count", 2);
    evt.add("db.ms", 1.5);
    evt.add("db.ms", 2.25);
    const done = evt.finish({ status_code: 200 });
    expect(done).toMatchObject({
      service: "nido-server",
      version: "abc123",
      kind: "http",
      name: "GET /pages/:id",
      request_id: "req-1",
      outcome: "ok",
      status_code: 200,
      "page.id": "p1",
      "ops.count": 3,
      "db.ms": 3.75,
      "db.queries": 0,
    });
    expect(Date.parse(done.ts)).not.toBeNaN();
    expect(done.duration_ms).toBeGreaterThanOrEqual(0);
  });

  it("marks the outcome as error when an error was recorded", () => {
    const evt = newEvent();
    evt.recordError(new Error("boom"));
    expect(evt.finish({ status_code: 500 })).toMatchObject({
      outcome: "error",
      error: { type: "Error", message: "boom" },
    });
  });

  it("ignores changes after it has finished, so late callbacks can't alter an emitted event", () => {
    const evt = newEvent();
    const done = evt.finish();
    evt.inc("db.queries");
    expect(done["db.queries"]).toBe(0);
    expect(evt.finished).toBe(true);
  });

  it("times a block of work into a field", async () => {
    const evt = newEvent();
    const stop = evt.time("render.ms");
    await new Promise((r) => setTimeout(r, 5));
    stop();
    expect(evt.finish()["render.ms"]).toBeGreaterThan(0);
  });
});

describe("event context", () => {
  it("makes the event current inside runWithEvent, across awaits, and nowhere else", async () => {
    const evt = newEvent();
    expect(currentEvent()).toBeUndefined();
    await runWithEvent(evt, async () => {
      await new Promise((r) => setTimeout(r, 1));
      expect(currentEvent()).toBe(evt);
    });
    expect(currentEvent()).toBeUndefined();
  });
});

describe("serializeError", () => {
  class OpsRejected extends Error {}
  class VersionConflict extends Error {
    readonly code = "version_conflict";
  }

  it("keeps the whole cause chain, root cause first", () => {
    const error = new OpsRejected("ops rejected", { cause: new VersionConflict("block changed") });
    const serialized = serializeError(error);
    expect(serialized).toMatchObject({ type: "OpsRejected", message: "ops rejected" });
    expect(serialized.causes).toEqual([
      { type: "VersionConflict", message: "block changed", code: "version_conflict" },
      { type: "OpsRejected", message: "ops rejected" },
    ]);
    expect(serialized.stack).toContain("ops rejected");
  });

  it("handles thrown values that aren't errors", () => {
    expect(serializeError("nope")).toEqual({
      type: "NonError",
      message: "nope",
      causes: [{ type: "NonError", message: "nope" }],
    });
  });

  it("stops at a cause cycle", () => {
    const a = new Error("a");
    const b = new Error("b", { cause: a });
    (a as { cause?: unknown }).cause = b;
    expect(serializeError(b).causes.length).toBeLessThanOrEqual(10);
  });
});
