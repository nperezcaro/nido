// Acceptance (N0-11): the worker command can't start without the pg-boss migration, and starts with it.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createTestDatabase, useTestDatabase } from "@nido/testkit/integration";
import { queryRows } from "@nido/testkit/tooling";
import { describe, expect, inject, it } from "vitest";

const worker = fileURLToPath(new URL("./worker.ts", import.meta.url));

function startWorker(databaseUrl: string) {
  const { garage } = inject("integration");
  const child = spawn(process.execPath, [worker], {
    env: {
      PATH: process.env.PATH,
      DATABASE_URL: databaseUrl,
      S3_ENDPOINT: garage.s3Url,
      S3_REGION: garage.region,
      S3_BUCKET: garage.bucket,
      S3_ACCESS_KEY_ID: garage.accessKeyId,
      S3_SECRET_ACCESS_KEY: garage.secretAccessKey,
      SHUTDOWN_GRACE_MS: "1000",
    },
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => {
    stdout += d;
  });
  child.stderr.on("data", (d) => {
    stderr += d;
  });
  const exited = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
  return { child, exited, output: () => ({ stdout, stderr }) };
}

describe("worker command", () => {
  const migrated = useTestDatabase();

  it("exits with code 1 when pg-boss isn't migrated", async () => {
    const bare = await createTestDatabase(inject("integration"), { empty: true });
    try {
      const run = startWorker(bare.appUrl);
      expect(await run.exited).toBe(1);
      expect(run.output().stderr).toContain("pg-boss is not installed");
    } finally {
      await bare.drop();
    }
  }, 20_000);

  it("starts on a migrated database, registers the maintenance schedules, and stops cleanly on SIGTERM", async () => {
    const run = startWorker(migrated.appUrl);
    const started = Date.now();
    while (!run.output().stdout.includes('"kind":"boot"') && Date.now() - started < 15_000) {
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(run.output().stdout).toContain('"kind":"boot"');
    const schedules = await queryRows<{ name: string; cron: string; timezone: string }>(
      migrated.url,
      "select name, cron, timezone from pgboss.schedule order by name",
    );
    expect(schedules).toEqual([
      { name: "maintenance.audit-default-check", cron: "30 3 * * *", timezone: "UTC" },
      { name: "maintenance.audit-partitions", cron: "10 3 * * *", timezone: "UTC" },
      { name: "maintenance.telemetry-partitions", cron: "5 * * * *", timezone: "UTC" },
      { name: "maintenance.telemetry-retention", cron: "20 3 * * *", timezone: "UTC" },
    ]);
    run.child.kill("SIGTERM");
    expect(await run.exited).toBe(0);
    expect(run.output().stdout).toContain('"kind":"stopped"');
  }, 20_000);
});
