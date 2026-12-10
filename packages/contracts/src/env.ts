import { z } from "zod";

// Environment of nido-server (12-factor, architecture.md §6.4). Validated at boot; the process refuses to start on a
// bad config. Empty strings count as missing. Messages never include the value (it may be a secret).

const blankIsMissing = (value: unknown): unknown => (value === "" ? undefined : value);
const env = <T extends z.ZodType>(schema: T) => z.preprocess(blankIsMissing, schema);

export const WorkerEnv = z.object({
  NIDO_VERSION: env(z.string().default("dev")),
  SERVER_PORT: env(
    z.coerce.number({ error: "must be a number" }).int().min(1).max(65535, "must be 1–65535").default(3000),
  ),
  SHUTDOWN_GRACE_MS: env(z.coerce.number({ error: "must be a number" }).int().min(0).default(10_000)),
  DATABASE_URL: env(z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// URL" })),
  S3_ENDPOINT: env(z.url({ protocol: /^https?$/, error: "must be an http(s) URL" })),
  S3_REGION: env(z.string()),
  S3_BUCKET: env(z.string()),
  S3_ACCESS_KEY_ID: env(z.string()),
  S3_SECRET_ACCESS_KEY: env(z.string()),
});
export type WorkerEnv = z.infer<typeof WorkerEnv>;

/** The HTTP server also signs people in (ADR-008). */
export const ServerEnv = WorkerEnv.extend({
  /** Where people open Nido, e.g. https://nido.perez-hc.com (OIDC redirect URI, cookies, CSRF Origin check). */
  PUBLIC_URL: env(z.url({ protocol: /^https?$/, error: "must be an http(s) URL" })),
  OIDC_ISSUER: env(z.url({ protocol: /^https?$/, error: "must be an http(s) URL" })),
  OIDC_CLIENT_ID: env(z.string()),
  OIDC_CLIENT_SECRET: env(z.string()),
  /** Comma-separated emails allowed to sign in (on top of the Pocket ID group). */
  NIDO_ALLOWED_EMAILS: env(z.string()),
  /** Encrypts the short-lived sign-in cookies; at least 32 characters. */
  SESSION_SECRET: env(z.string().min(32, "must be at least 32 characters")),
  /** The built web app (apps/web/dist) to serve; set in the image. Unset in dev, where Vite serves it. */
  WEB_DIST_DIR: env(z.string().optional()),
});
export type ServerEnv = z.infer<typeof ServerEnv>;
