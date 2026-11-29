// Acceptance (N0-09): a bad environment stops start-up with a list of what's wrong.
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);
const main = fileURLToPath(new URL("./main.ts", import.meta.url));

describe("server start-up", () => {
  it("exits with code 1 and lists every missing variable when the environment is incomplete", async () => {
    const result = await run(process.execPath, [main], { env: { PATH: process.env.PATH }, timeout: 15_000 }).then(
      () => ({ code: 0, stderr: "" }),
      (error: { code: number; stderr: string }) => ({ code: error.code, stderr: error.stderr }),
    );
    expect(result.code).toBe(1);
    for (const name of ["DATABASE_URL", "S3_ENDPOINT", "S3_BUCKET", "S3_SECRET_ACCESS_KEY"]) {
      expect(result.stderr).toContain(`${name} is missing`);
    }
  }, 20_000); // a cold child process can be slow while the integration containers start in parallel

  it("exits with code 1 when WEB_DIST_DIR has no built web app", async () => {
    const empty = mkdtempSync(join(tmpdir(), "nido-empty-web-"));
    const env = {
      PATH: process.env.PATH,
      DATABASE_URL: "postgres://nido_app:x@127.0.0.1:1/nido",
      S3_ENDPOINT: "http://127.0.0.1:1",
      S3_REGION: "garage",
      S3_BUCKET: "nido",
      S3_ACCESS_KEY_ID: "GK",
      S3_SECRET_ACCESS_KEY: "s",
      PUBLIC_URL: "http://localhost:3000",
      OIDC_ISSUER: "http://127.0.0.1:1",
      OIDC_CLIENT_ID: "nido",
      OIDC_CLIENT_SECRET: "s",
      NIDO_ALLOWED_EMAILS: "a@example.com",
      SESSION_SECRET: "a-session-secret-that-is-long-enough-123",
      SERVER_PORT: "39117",
      WEB_DIST_DIR: empty,
    };
    const result = await run(process.execPath, [main], { env, timeout: 15_000 }).then(
      () => ({ code: 0, stderr: "" }),
      (error: { code: number; stderr: string }) => ({ code: error.code, stderr: error.stderr }),
    );
    rmSync(empty, { recursive: true, force: true });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`WEB_DIST_DIR (${empty}) has no index.html`);
  }, 20_000);
});
