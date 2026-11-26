import { Hono } from "hono";

export interface AppOptions {
  /** Git SHA of the running build ("dev" locally). */
  version: string;
}

export function createApp(options: AppOptions): Hono {
  const app = new Hono();

  app.get("/healthz", (c) => {
    c.header("Cache-Control", "no-store");
    return c.json({ status: "ok", service: "nido-server", version: options.version });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));

  return app;
}
