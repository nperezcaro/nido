import { createEventSink } from "@nido/app";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { createReadiness } from "./readiness.ts";

const ok = { name: "postgres", check: async () => {} };
const down = (name: string, message = "connection refused") => ({
  name,
  check: async () => {
    throw new Error(message);
  },
});
const hanging = { name: "garage", check: () => new Promise<void>(() => {}) };

const readyz = async (readiness: ReturnType<typeof createReadiness>) => {
  const res = await createApp({ version: "test", readiness, sink: quietSink }).request("/readyz");
  const body = (await res.json()) as { status: string; checks: Record<string, string> };
  return { status: res.status, body, cacheControl: res.headers.get("cache-control") };
};

const quietSink = createEventSink({ stdout: () => {} });

describe("GET /readyz", () => {
  it("is 200 when every dependency answers", async () => {
    const result = await readyz(createReadiness([ok, { name: "garage", check: async () => {} }]));
    expect(result).toEqual({
      status: 200,
      body: { status: "ready", checks: { postgres: "ok", garage: "ok" } },
      cacheControl: "no-store",
    });
  });

  it("is 503 and names the dependency that is down", async () => {
    const result = await readyz(createReadiness([ok, down("garage", "ECONNREFUSED 127.0.0.1:3900")]));
    expect(result.status).toBe(503);
    expect(result.body).toEqual({
      status: "not_ready",
      checks: { postgres: "ok", garage: "down: ECONNREFUSED 127.0.0.1:3900" },
    });
  });

  it("treats a check that doesn't answer in time as down", async () => {
    const result = await readyz(createReadiness([ok, hanging], { timeoutMs: 50 }));
    expect(result.status).toBe(503);
    expect(result.body.checks.garage).toBe("down: no answer within 50 ms");
  });

  it("is 503 once shutdown has started, so the load balancer stops sending traffic", async () => {
    const readiness = createReadiness([ok]);
    readiness.markShuttingDown();
    const result = await readyz(readiness);
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ status: "shutting_down", checks: {} });
  });

  it("keeps /healthz at 200 while shutting down: the process is alive", async () => {
    const readiness = createReadiness([down("postgres")]);
    readiness.markShuttingDown();
    const res = await createApp({ version: "test", readiness, sink: quietSink }).request("/healthz");
    expect(res.status).toBe(200);
  });
});
