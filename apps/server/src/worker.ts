// nido-worker entrypoint (same image as the server, different command): runs pg-boss jobs, one wide event per run,
// and stops gracefully on SIGTERM/SIGINT. Refuses to start if the config is invalid or pg-boss isn't migrated.
import { createDatabase, createEventSink, createJobRunner, postgresEventStore } from "@nido/app";
import { ConfigError, loadConfig } from "./config.ts";
import { jobs } from "./jobs/index.ts";

const log = (fields: Record<string, unknown>): void => {
  process.stdout.write(`${JSON.stringify({ ts: new Date().toISOString(), service: "nido-worker", ...fields })}\n`);
};

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig(process.env, "worker");
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  process.stderr.write(`${error.message.replace("nido-server", "nido-worker")}\n`);
  process.exit(1);
}

const db = createDatabase(config.databaseUrl, {
  maxConnections: 4,
  onConnectionError: (error) => log({ kind: "db_pool_error", message: error.message }),
});
const sink = createEventSink({ store: postgresEventStore(db) });
const runner = createJobRunner({ connectionString: config.databaseUrl, db, sink, version: config.version, jobs });

try {
  await runner.start();
} catch (error) {
  process.stderr.write(`nido-worker can't start: ${error instanceof Error ? error.message : String(error)}\n`);
  await runner.stop({ graceMs: 0 }).catch(() => {});
  await sink.close();
  await db.destroy();
  process.exit(1);
}
log({ kind: "boot", version: config.version, jobs: jobs.map((j) => j.name) });

let stopping = false;
const stop = async (signal: string): Promise<void> => {
  if (stopping) return;
  stopping = true;
  log({ kind: "shutdown", signal, grace_ms: config.shutdownGraceMs });
  await runner.stop({ graceMs: config.shutdownGraceMs });
  await sink.close();
  await db.destroy();
  log({ kind: "stopped" });
  process.exit(0);
};
process.on("SIGTERM", () => void stop("SIGTERM"));
process.on("SIGINT", () => void stop("SIGINT"));
