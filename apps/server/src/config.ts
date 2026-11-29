import { ServerEnv, WorkerEnv } from "@nido/contracts";

export interface Config {
  version: string;
  port: number;
  shutdownGraceMs: number;
  databaseUrl: string;
  s3: { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };
  /** Only for the HTTP server (`loadConfig(env, "server")`). */
  auth?: AuthConfig;
  /** The built web app to serve (server only; set in the image). */
  webDir?: string;
}

export interface AuthConfig {
  publicUrl: string;
  oidc: { issuer: string; clientId: string; clientSecret: string };
  allowedEmails: string[];
  sessionSecret: string;
}

/** The environment is unusable. `problems` names every variable that is missing or invalid (never its value). */
export class ConfigError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`nido-server can't start, the environment is not valid:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.problems = problems;
  }
}

export function loadConfig(env: Record<string, string | undefined>, kind: "server" | "worker" = "server"): Config {
  const parsed = (kind === "server" ? ServerEnv : WorkerEnv).safeParse(env);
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
  const server = kind === "server" ? (e as ServerEnv) : undefined;
  const auth = server ? toAuth(server) : undefined;
  return {
    ...(auth ? { auth } : {}),
    ...(server?.WEB_DIST_DIR ? { webDir: server.WEB_DIST_DIR } : {}),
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

function toAuth(e: ServerEnv): AuthConfig {
  return {
    publicUrl: e.PUBLIC_URL.replace(/\/$/, ""),
    oidc: { issuer: e.OIDC_ISSUER, clientId: e.OIDC_CLIENT_ID, clientSecret: e.OIDC_CLIENT_SECRET },
    allowedEmails: e.NIDO_ALLOWED_EMAILS.split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
    sessionSecret: e.SESSION_SECRET,
  };
}
