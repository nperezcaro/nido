// Acceptance (N0-09): a bad environment stops start-up with a list of what's wrong.
import { execFile } from "node:child_process";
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
});
