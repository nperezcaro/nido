// HTTP server start and graceful close: stop accepting connections, let in-flight requests finish within the grace
// period, then cut off whatever is left. Long-lived streams (SSE) listen to `shutdownSignal` and end themselves.
import type { Server } from "node:http";
import { serve } from "@hono/node-server";

export interface HttpServer {
  port: number;
  /** Aborted as soon as close() starts. */
  shutdownSignal: AbortSignal;
  close(): Promise<void>;
}

export function startHttpServer(
  app: { fetch: (request: Request) => Response | Promise<Response> },
  options: { port: number; graceMs: number },
): Promise<HttpServer> {
  const shutdown = new AbortController();
  return new Promise((resolve, reject) => {
    const server = serve({ fetch: app.fetch, port: options.port }, (info) => {
      server.off("error", reject);
      resolve({
        port: info.port,
        shutdownSignal: shutdown.signal,
        close: () => close(server as Server, shutdown, options.graceMs),
      });
    });
    // e.g. EADDRINUSE: fail start-up with a clear error instead of an unhandled "error" event.
    server.once("error", reject);
  });
}

function close(server: Server, shutdown: AbortController, graceMs: number): Promise<void> {
  shutdown.abort();
  return new Promise((resolve) => {
    const cutOff = setTimeout(() => server.closeAllConnections(), graceMs);
    server.close(() => {
      clearTimeout(cutOff);
      resolve();
    });
    server.closeIdleConnections();
  });
}
