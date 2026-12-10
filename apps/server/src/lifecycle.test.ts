import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { startHttpServer } from "./lifecycle.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function slowApp(): Hono {
  const app = new Hono();
  app.get("/slow", async (c) => {
    await sleep(300);
    return c.text("done");
  });
  app.get("/fast", (c) => c.text("fast"));
  return app;
}

describe("startHttpServer graceful close", () => {
  it("lets in-flight requests finish, then stops accepting connections", async () => {
    const server = await startHttpServer(slowApp(), { port: 0, graceMs: 2_000 });
    const base = `http://127.0.0.1:${server.port}`;

    const inFlight = fetch(`${base}/slow`).then(async (r) => ({ status: r.status, body: await r.text() }));
    await sleep(50);
    const closed = server.close();

    expect(await inFlight).toEqual({ status: 200, body: "done" });
    await closed;
    await expect(fetch(`${base}/fast`)).rejects.toThrow();
  });

  it("cuts off requests still running after the grace period", async () => {
    const server = await startHttpServer(slowApp(), { port: 0, graceMs: 50 });
    const inFlight = fetch(`http://127.0.0.1:${server.port}/slow`).then(
      () => "finished",
      () => "cut off",
    );
    await sleep(20);
    await server.close();
    // Had close() waited for the 300 ms request, it would have finished; being cut off proves the grace period held.
    expect(await inFlight).toBe("cut off");
  });

  it("aborts its shutdown signal first, so long-lived streams (SSE) can end themselves", async () => {
    const server = await startHttpServer(slowApp(), { port: 0, graceMs: 100 });
    expect(server.shutdownSignal.aborted).toBe(false);
    await server.close();
    expect(server.shutdownSignal.aborted).toBe(true);
  });

  it("rejects instead of crashing when the port is already taken", async () => {
    const first = await startHttpServer(slowApp(), { port: 0, graceMs: 100 });
    try {
      await expect(startHttpServer(slowApp(), { port: first.port, graceMs: 100 })).rejects.toThrow(/EADDRINUSE/);
    } finally {
      await first.close();
    }
  });
});
