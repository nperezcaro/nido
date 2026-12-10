// nido-server entrypoint: validate config, connect, serve, and shut down gracefully on SIGTERM/SIGINT.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createDatabase, createEventSink, createS3BlobStore, postgresEventStore, systemClock } from "@nido/app";
import { createOidc } from "./auth/oidc.ts";
import { blobStoreCheck, postgresCheck } from "./checks.ts";
import { ConfigError, loadConfig } from "./config.ts";
import { createApp } from "./http/app.ts";
import { createReadiness } from "./http/readiness.ts";
import { startHttpServer } from "./lifecycle.ts";

// Process lifecycle messages (boot, shutdown) are single JSON lines; requests get wide events.
const log = (fields: Record<string, unknown>): void => {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), service: "nido-server", ...fields })}\n`);
};

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig(process.env);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}

// A misbuilt image would otherwise answer every page with 404.
if (config.webDir && !existsSync(join(config.webDir, "index.html"))) {
  process.stderr.write(`nido-server can't start: WEB_DIST_DIR (${config.webDir}) has no index.html\n`);
  process.exit(1);
}

const db = createDatabase(config.databaseUrl, {
  onConnectionError: (error) => log({ kind: "db_pool_error", message: error.message }),
});
const blobs = createS3BlobStore(config.s3);
const readiness = createReadiness([postgresCheck(db), blobStoreCheck(blobs)]);
// One JSON line per request on stdout, plus batched inserts into telemetry.wide_event.
const sink = createEventSink({ store: postgresEventStore(db) });
const auth = config.auth;
if (!auth) throw new Error("server config without sign-in settings");
const app = createApp({
  version: config.version,
  readiness,
  sink,
  auth: {
    db,
    clock: systemClock,
    oidc: createOidc(auth.oidc),
    publicUrl: auth.publicUrl,
    allowedEmails: auth.allowedEmails,
    sessionSecret: auth.sessionSecret,
  },
  ...(config.webDir ? { web: { dir: config.webDir } } : {}),
});
const server = await startHttpServer(app, {
  port: config.port,
  graceMs: config.shutdownGraceMs,
}).catch(async (error: unknown) => {
  process.stderr.write(`nido-server can't listen on port ${config.port}: ${String(error)}\n`);
  await db.destroy();
  process.exit(1);
});
log({ kind: "boot", version: config.version, port: server.port });

let stopping = false;
const stop = async (signal: string): Promise<void> => {
  if (stopping) return;
  stopping = true;
  log({ kind: "shutdown", signal, grace_ms: config.shutdownGraceMs });
  readiness.markShuttingDown();
  await server.close();
  await sink.close(); // store the last events before the pool goes away
  await db.destroy();
  log({ kind: "stopped" });
  process.exit(0);
};
process.on("SIGTERM", () => void stop("SIGTERM"));
process.on("SIGINT", () => void stop("SIGINT"));
