// HTTP server entrypoint. Config validation (Zod env schema) arrives in N0-09.
import { serve } from "@hono/node-server";
import { createApp } from "./http/app.ts";

const port = Number(process.env.SERVER_PORT ?? 3000);
const app = createApp({ version: process.env.NIDO_VERSION ?? "dev" });

serve({ fetch: app.fetch, port }, (info) => {
  process.stdout.write(`${JSON.stringify({ kind: "boot", service: "nido-server", port: info.port })}\n`);
});
