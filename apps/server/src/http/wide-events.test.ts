import { currentEvent, type EventSink, type FinishedEvent } from "@nido/app";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { handleErrors, wideEvents } from "./wide-events.ts";

function testApp() {
  const events: FinishedEvent[] = [];
  const sink: EventSink = { write: (e) => events.push(e), flush: async () => {}, close: async () => {} };
  const app = new Hono();
  app.use("*", wideEvents({ sink, version: "test" }));
  app.onError(handleErrors);
  app.get("/things/:id", (c) => {
    currentEvent()?.set("page.id", c.req.param("id"));
    return c.json({ ok: true });
  });
  app.get("/boom", () => {
    throw new Error("outer", { cause: new Error("inner") });
  });
  app.get("/slowly/:id", async (c) => {
    await new Promise((r) => setTimeout(r, Number(c.req.query("ms") ?? 0)));
    currentEvent()?.set("page.id", c.req.param("id"));
    return c.text("ok");
  });
  return { app, events };
}

describe("wide-event middleware", () => {
  it("emits exactly one event per request, named after the route template", async () => {
    const { app, events } = testApp();
    const res = await app.request("/things/42");
    expect(res.status).toBe(200);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "http",
      service: "nido-server",
      version: "test",
      name: "GET /things/:id",
      outcome: "ok",
      status_code: 200,
      "page.id": "42",
    });
  });

  it("emits exactly one event when the handler throws, with the error and its causes", async () => {
    const { app, events } = testApp();
    const res = await app.request("/boom");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal", request_id: res.headers.get("x-request-id") });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ name: "GET /boom", outcome: "error", status_code: 500 });
    expect(events[0]?.error?.causes.map((c) => c.message)).toEqual(["inner", "outer"]);
  });

  it("emits one event for unknown routes too", async () => {
    const { app, events } = testApp();
    await app.request("/nope");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ name: "GET (unmatched)", status_code: 404, outcome: "ok" });
  });

  it("returns the request id in X-Request-Id and puts the same id on the event", async () => {
    const { app, events } = testApp();
    const res = await app.request("/things/1");
    const id = res.headers.get("x-request-id");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(events[0]?.request_id).toBe(id);
  });

  it("keeps a well-formed incoming X-Request-Id and replaces a malformed one", async () => {
    const { app, events } = testApp();
    const kept = await app.request("/things/1", { headers: { "X-Request-Id": "cf-abc_123-XYZ" } });
    expect(kept.headers.get("x-request-id")).toBe("cf-abc_123-XYZ");
    const replaced = await app.request("/things/1", { headers: { "X-Request-Id": "bad id; drop table" } });
    expect(replaced.headers.get("x-request-id")).not.toBe("bad id; drop table");
    expect(events.map((e) => e.request_id)).toEqual(["cf-abc_123-XYZ", replaced.headers.get("x-request-id")]);
  });

  it("sends a Server-Timing header with db and total", async () => {
    const { app } = testApp();
    const res = await app.request("/things/1");
    expect(res.headers.get("server-timing")).toMatch(/^db;dur=\d+(\.\d+)?, total;dur=\d+(\.\d+)?$/);
  });

  it("keeps concurrent requests' events apart", async () => {
    const { app, events } = testApp();
    await Promise.all([app.request("/slowly/a?ms=20"), app.request("/slowly/b?ms=1")]);
    expect(events.map((e) => e["page.id"]).sort()).toEqual(["a", "b"]);
    expect(new Set(events.map((e) => e.request_id)).size).toBe(2);
  });
});
