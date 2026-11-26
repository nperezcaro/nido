import type { EventSink } from "@nido/app";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.ts";
import { type AuthDeps, authRoutes } from "./auth-routes.ts";
import type { Readiness } from "./readiness.ts";
import { handleErrors, wideEvents } from "./wide-events.ts";

export interface AppOptions {
  /** Git SHA of the running build ("dev" locally). */
  version: string;
  readiness: Readiness;
  /** Where each request's wide event goes. */
  sink: EventSink;
  /** Sign-in, sessions and /api/me (absent in tests that only need health endpoints). */
  auth?: AuthDeps;
}

export function createApp(options: AppOptions): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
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

  if (options.auth) app.route("/", authRoutes(options.auth));

  app.notFound((c) => c.json({ error: "not_found" }, 404));

  return app;
}
