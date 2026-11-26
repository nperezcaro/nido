import { z } from "zod";

// Environment of nido-server (12-factor, architecture.md §6.4). Validated at boot; the process refuses to start on a
// bad config. Empty strings count as missing. Messages never include the value (it may be a secret).

const blankIsMissing = (value: unknown): unknown => (value === "" ? undefined : value);
const env = <T extends z.ZodType>(schema: T) => z.preprocess(blankIsMissing, schema);

export const ServerEnv = z.object({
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
export type ServerEnv = z.infer<typeof ServerEnv>;
