// The dependencies /readyz checks. pg-boss joins in N0-11; N0-12 replaces the Garage reachability probe with a
// signed BlobStore check (credentials + bucket).
import { type Database, pingDatabase } from "@nido/app";
import type { ReadinessCheck } from "./http/readiness.ts";

export function postgresCheck(db: Database): ReadinessCheck {
  return { name: "postgres", check: () => pingDatabase(db) };
}

/** Garage answers on its S3 API. Any HTTP answer below 500 (an unsigned request gets 403) means it is serving. */
export function garageCheck(s3: { endpoint: string; bucket: string }): ReadinessCheck {
  return {
    name: "garage",
    async check() {
      const res = await fetch(`${s3.endpoint}/${s3.bucket}`, { method: "HEAD", signal: AbortSignal.timeout(1_500) });
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
    },
  };
}
