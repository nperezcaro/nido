// The dependencies /readyz checks. pg-boss is checked by the worker (it refuses to start without its schema).
import { type BlobStore, type Database, pingDatabase } from "@nido/app";
import type { ReadinessCheck } from "./http/readiness.ts";

export function postgresCheck(db: Database): ReadinessCheck {
  return { name: "postgres", check: () => pingDatabase(db) };
}

/** Garage answers a signed request for the bucket: endpoint, credentials and bucket are all right. */
export function blobStoreCheck(store: BlobStore): ReadinessCheck {
  return { name: "garage", check: () => store.ping() };
}
