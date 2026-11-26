import { ServerEnv } from "@nido/contracts";

export interface Config {
  version: string;
  port: number;
  shutdownGraceMs: number;
  databaseUrl: string;
  s3: { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };
}

/** The environment is unusable. `problems` names every variable that is missing or invalid (never its value). */
export class ConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`nido-server can't start, the environment is not valid:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.problems = problems;
  }
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const parsed = ServerEnv.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => {
        const name = String(issue.path[0] ?? "environment");
        const missing = env[name] === undefined || env[name] === "";
        return missing ? `${name} is missing` : `${name} ${issue.message}`;
      }),
    );
  }
  const e = parsed.data;
  return {
    version: e.NIDO_VERSION,
    port: e.SERVER_PORT,
    shutdownGraceMs: e.SHUTDOWN_GRACE_MS,
    databaseUrl: e.DATABASE_URL,
    s3: {
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      bucket: e.S3_BUCKET,
      accessKeyId: e.S3_ACCESS_KEY_ID,
      secretAccessKey: e.S3_SECRET_ACCESS_KEY,
    },
  };
}
