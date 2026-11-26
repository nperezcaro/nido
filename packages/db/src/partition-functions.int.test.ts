// Migration 0003: the partition functions run with the owner's rights for nido_app only.
import { useTestDatabase } from "@nido/testkit/integration";
import { queryRows } from "@nido/testkit/tooling";
import { describe, expect, it } from "vitest";

describe("partition maintenance functions", () => {
  const db = useTestDatabase();

  it("let nido_app create partitions, which the owner (not nido_app) owns", async () => {
    const [row] = await queryRows<{ created: number }>(
      db.appUrl,
      "select audit.ensure_partitions(0, '2040-05-10T00:00:00Z') as created",
    );
    expect(row?.created).toBe(1);
    const [owner] = await queryRows<{ owner: string }>(
      db.url,
      "select tableowner as owner from pg_tables where schemaname = 'audit' and tablename = 'change_2040_05'",
    );
    expect(owner?.owner).not.toBe("nido_app");
  });

  it("can't be executed by roles other than nido_app (and the owner)", async () => {
    const readonlyUrl = db.appUrl.replace("nido_app:nido_app", "nido_readonly:nido_readonly");
    await expect(queryRows(readonlyUrl, "select telemetry.ensure_partitions(0)")).rejects.toThrow(/permission denied/);
  });

  it("keep their default arguments, so the planning suite's calls still work", async () => {
    const [row] = await queryRows<{ dropped: number }>(
      db.url,
      "select telemetry.drop_partitions_older_than('30 days') as dropped",
    );
    expect(row?.dropped).toBe(0);
  });
});
