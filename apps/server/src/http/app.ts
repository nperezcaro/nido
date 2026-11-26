import type { EventSink } from "@nido/app";
import { Hono } from "hono";
import type { Readiness } from "./readiness.ts";
import { handleErrors, wideEvents } from "./wide-events.ts";

export interface AppOptions {
  /** Git SHA of the running build ("dev" locally). */
  version: string;
  readiness: Readiness;
  /** Where each request's wide event goes. */
  sink: EventSink;
}

export function createApp(options: AppOptions): Hono {
  const app = new Hono();
  app.use("*", wideEvents({ sink: options.sink, version: options.version }));
  app.onError(handleErrors);

  // Liveness: the process is up. Never checks dependencies, or a database outage would restart every pod.
  app.get("/healthz", (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({ status: "ok", service: "nido-server", version: options.version });
  });

  // Readiness: dependencies answer and we're not shutting down.
  app.get("/readyz", async (c) => {
    const report = await options.readiness.run();
    c.header("Cache-Control", "no-store");
    return c.json(report, report.status === "ready" ? 200 : 503);
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));

  return app;
}
