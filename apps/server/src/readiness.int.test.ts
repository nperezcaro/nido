// Acceptance (N0-09): /readyz turns 503 when Postgres stops. The server reaches the shared test Postgres through a
// TCP proxy; stopping the proxy cuts every connection, which is what the server sees when Postgres goes down.
import { createDatabase, createEventSink, createS3BlobStore, type Database } from "@nido/app";
import type { IntegrationEnv } from "@nido/testkit/integration";
import { useTestDatabase } from "@nido/testkit/integration";
import { startTcpProxy, type TcpProxy } from "@nido/testkit/tooling";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { blobStoreCheck, postgresCheck } from "./checks.ts";
import { createApp } from "./http/app.ts";
import { createReadiness } from "./http/readiness.ts";

const quietSink = createEventSink({ stdout: () => {} });

const garageConfig = (garage: IntegrationEnv["garage"]) => ({
  endpoint: garage.s3Url,
  region: garage.region,
  bucket: garage.bucket,
  accessKeyId: garage.accessKeyId,
  secretAccessKey: garage.secretAccessKey,
});

describe("/readyz against real dependencies", () => {
  const testDb = useTestDatabase();
  let proxy: TcpProxy;
  let db: Database;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    const target = new URL(testDb.appUrl);
    proxy = await startTcpProxy(target.hostname, Number(target.port));
    db = createDatabase(proxy.url(testDb.appUrl));
    const { garage }: IntegrationEnv = inject("integration");
    const readiness = createReadiness([postgresCheck(db), blobStoreCheck(createS3BlobStore(garageConfig(garage)))], {
      timeoutMs: 5_000,
    });
    app = createApp({ version: "test", readiness, sink: quietSink });
  });
  afterAll(async () => {
    await db?.destroy();
    await proxy?.stop();
  });

  it("is ready while Postgres and Garage answer", async () => {
    const res = await app.request("/readyz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ready", checks: { postgres: "ok", garage: "ok" } });
  });

  it("returns 503 naming Postgres once Postgres is gone, without crashing the process", async () => {
    await proxy.stop();
    const res = await app.request("/readyz");
    expect(res.status).toBe(503);
    const body = (await res.json()) as { checks: Record<string, string> };
    expect(body.checks.postgres).toMatch(/^down: /);
    expect(body.checks.garage).toBe("ok");
  });

  it("reports Garage down when its credentials are wrong, not just when it is unreachable", async () => {
    const { garage }: IntegrationEnv = inject("integration");
    const check = blobStoreCheck(createS3BlobStore({ ...garageConfig(garage), secretAccessKey: "wrong" }));
    await expect(check.check()).rejects.toThrow();
  });
});
