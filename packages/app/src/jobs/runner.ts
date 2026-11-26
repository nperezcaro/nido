// Background jobs on pg-boss (ADR-010). A job is a named, Zod-typed unit of work; each run gets one wide event
// (kind "job", request_id = job id) and runs like a use case, as the system actor with client "job".
// pg-boss's schema comes from migration 0002; the runner never creates or migrates it (the runtime role can't run
// DDL), so start() fails on a database without it.
import { PgBoss } from "pg-boss";
import type { z } from "zod";
import type { Actor } from "../actor.ts";
import { type Clock, systemClock } from "../clock.ts";
import type { Database } from "../database.ts";
import type { EventSink } from "../telemetry/sink.ts";
import { runWithEvent, WideEvent } from "../telemetry/wide-event.ts";
import type { UseCaseContext } from "../tx.ts";

/** Jobs act as the system: no user (audit actor_id is null), client "job". */
export const SYSTEM_ACTOR: Actor = { userId: "", client: "job", scopes: [] };

export interface JobContext extends UseCaseContext {
  jobId: string;
  clock: Clock;
  /** Aborted when pg-boss expires the job or the worker stops past its grace period. */
  signal: AbortSignal;
}

export interface JobSpec<T> {
  name: string;
  data: z.ZodType<T>;
  /** Retries after a failure (pg-boss default 2). */
  retryLimit?: number;
  /** How long a run may take before pg-boss expires it (default 15 min). */
  expireInSeconds?: number;
  /** Cron expression (UTC) for recurring jobs; registered by the worker. */
  schedule?: string;
  run(ctx: JobContext, data: T): Promise<void>;
}

export interface Job<T> {
  readonly name: string;
  readonly spec: Omit<JobSpec<T>, "run" | "data">;
  parse(raw: unknown): T;
  execute(ctx: JobContext, raw: unknown): Promise<void>;
}

export function defineJob<T>(spec: JobSpec<T>): Job<T> {
  return {
    name: spec.name,
    spec,
    parse: (raw) => spec.data.parse(raw),
    execute: (ctx, raw) => spec.run(ctx, spec.data.parse(raw)),
  };
}

export interface JobRunner {
  /** Connects, checks the pg-boss schema, creates the queues and (when `work`) starts handling jobs. */
  start(): Promise<void>;
  send<T>(job: Job<T>, data: T, options?: { startAfter?: Date; singletonKey?: string }): Promise<string>;
  /** Stops fetching, waits up to `graceMs` for running jobs, then closes pg-boss's connections. */
  stop(options?: { graceMs?: number }): Promise<void>;
}

export interface JobRunnerOptions {
  /** Runtime role (`nido_app`) connection string; pg-boss keeps its own small pool. */
  connectionString: string;
  db: Database;
  sink: EventSink;
  version: string;
  jobs: readonly Job<unknown>[];
  /** false = only send jobs (the HTTP server); true = also work them and register schedules (the worker). */
  work?: boolean;
  /** Register each job's cron schedule (default: same as `work`). Tests that send jobs by hand turn it off. */
  registerSchedules?: boolean;
  clock?: Clock;
  service?: string;
  pollingIntervalSeconds?: number;
}

export function createJobRunner(options: JobRunnerOptions): JobRunner {
  const service = options.service ?? "nido-worker";
  const work = options.work ?? true;
  const registerSchedules = options.registerSchedules ?? work;
  const clock = options.clock ?? systemClock;
  const boss = new PgBoss({
    connectionString: options.connectionString,
    schema: "pgboss",
    max: 4,
    // Schema changes only through migrations, never at runtime (see migration 0002).
    migrate: false,
    createSchema: false,
    persistQueueStats: false,
    reindex: false,
    // Schedules are registered and fired only by the worker.
    schedule: registerSchedules,
    supervise: work,
  });
  boss.on("error", (error) => {
    const evt = new WideEvent({ service, version: options.version, kind: "job" });
    evt.set("name", "pg-boss");
    evt.recordError(error);
    options.sink.write(evt.finish());
  });

  const runOne = async (
    job: Job<unknown>,
    raw: { id: string; data: unknown; retryCount: number; signal: AbortSignal },
  ) => {
    const evt = new WideEvent({ service, version: options.version, kind: "job", requestId: raw.id });
    evt.set("name", job.name);
    evt.set("job.id", raw.id);
    evt.set("job.retry", raw.retryCount);
    try {
      await runWithEvent(evt, () =>
        job.execute(
          { db: options.db, actor: SYSTEM_ACTOR, requestId: raw.id, jobId: raw.id, clock, signal: raw.signal },
          raw.data,
        ),
      );
    } catch (error) {
      evt.recordError(error);
      throw error; // pg-boss retries or fails the job
    } finally {
      options.sink.write(evt.finish());
    }
  };

  return {
    async start() {
      await boss.start();
      for (const job of options.jobs) {
        await boss.createQueue(job.name, {
          ...(job.spec.retryLimit !== undefined ? { retryLimit: job.spec.retryLimit } : {}),
          ...(job.spec.expireInSeconds !== undefined ? { expireInSeconds: job.spec.expireInSeconds } : {}),
        });
        if (!work) continue;
        await boss.work(
          job.name,
          { batchSize: 1, pollingIntervalSeconds: options.pollingIntervalSeconds ?? 2 },
          async (batch) => {
            for (const raw of batch) await runOne(job, raw);
          },
        );
        if (registerSchedules && job.spec.schedule) {
          await boss.schedule(job.name, job.spec.schedule, {}, { tz: "UTC" });
        }
      }
    },

    async send(job, data, sendOptions = {}) {
      const payload = job.parse(data);
      const id = await boss.send(job.name, payload as object, {
        ...(sendOptions.startAfter ? { startAfter: sendOptions.startAfter } : {}),
        ...(sendOptions.singletonKey ? { singletonKey: sendOptions.singletonKey } : {}),
      });
      if (!id) throw new Error(`job ${job.name} was not queued (singleton key already queued?)`);
      return id;
    },

    async stop(stopOptions = {}) {
      await boss.stop({ graceful: true, timeout: stopOptions.graceMs ?? 10_000, close: true });
    },
  };
}
