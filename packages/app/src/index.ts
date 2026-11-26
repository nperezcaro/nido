// Use cases (commands and queries): the only entry point for HTTP routes, jobs and (Phase 8) MCP tools.
// Adapters in apps/* import this package, never @nido/db, pg or kysely directly (Biome noRestrictedImports).
export type { DatabaseOptions } from "@nido/db";
export type { Actor, Client } from "./actor.ts";
export {
  createApiToken,
  type ResolvedToken,
  resolveApiToken,
  revokeApiToken,
  type TokenClient,
} from "./auth/api-tokens.ts";
export { getMe, homeMemberNames } from "./auth/me.ts";
export { createSession, endSession, resolveSession, SESSION_TTL_MS } from "./auth/sessions.ts";
export { type IdentityClaims, type SignInResult, signIn } from "./auth/sign-in.ts";
export { createSmokeToken } from "./auth/smoke.ts";
export {
  type BlobBody,
  type BlobObject,
  type BlobStore,
  BlobTooLargeError,
  blobKey,
  type PutOptions,
  type StoredBlob,
} from "./blobs/blob-store.ts";
export { createMemoryBlobStore } from "./blobs/memory-blob-store.ts";
export { createS3BlobStore, type S3BlobStoreConfig } from "./blobs/s3-blob-store.ts";
export { type Clock, fixedClock, systemClock } from "./clock.ts";
export { createDatabase, type Database } from "./database.ts";
export { ConflictError } from "./errors.ts";
export { pingDatabase } from "./health.ts";
export {
  createJobRunner,
  defineJob,
  type Job,
  type JobContext,
  type JobRunner,
  type JobSpec,
  SYSTEM_ACTOR,
} from "./jobs/runner.ts";
export { AuditDefaultPartitionNotEmpty, maintenanceJobs } from "./maintenance/partitions.ts";
export { postgresEventStore } from "./telemetry/postgres-store.ts";
export { createEventSink, type EventSink, type EventStore } from "./telemetry/sink.ts";
export {
  currentEvent,
  type EventKind,
  type FinishedEvent,
  runWithEvent,
  serializeError,
  WideEvent,
} from "./telemetry/wide-event.ts";
export type { UseCaseContext } from "./tx.ts";
export { createWorkspace } from "./workspaces/create-workspace.ts";
