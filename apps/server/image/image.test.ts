// N0-15 acceptance: the container image (docker/Dockerfile). Run with `pnpm test:image` after `pnpm image:build`
// (CI: after the image build, N0-16). NIDO_IMAGE picks the image (default nido:local, built with version "test").
// Postgres comes from Testcontainers; the image reaches it through the host's mapped port (host-gateway).
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  adminQuery,
  appUrl,
  createRoles,
  databaseUrl,
  migrate,
  migrationVersions,
  queryRows,
  startPostgres,
} from "@nido/testkit/tooling";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const exec = promisify(execFile);
const IMAGE = process.env.NIDO_IMAGE ?? "nido:local";
const VERSION = process.env.NIDO_IMAGE_VERSION ?? "test";

interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

async function docker(args: string[], timeout = 60_000): Promise<Run> {
  return exec("docker", args, { timeout, maxBuffer: 10_000_000 }).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
    (error: { code?: number; stdout?: string; stderr?: string }) => ({
      code: typeof error.code === "number" ? error.code : -1,
      stdout: error.stdout ?? "",
      stderr: error.stderr ?? "",
    }),
  );
}

/** A URL the container can use to reach a port published on the host. */
const fromContainer = (url: string): string => {
  const u = new URL(url);
  u.hostname = "host.docker.internal";
  return u.href;
};
const HOST_GATEWAY = ["--add-host", "host.docker.internal:host-gateway"];

describe(`container image ${IMAGE}`, () => {
  let postgres: Awaited<ReturnType<typeof startPostgres>>;
  let ownerUrl: string;
  let emptyUrl: string;

  beforeAll(async () => {
    postgres = await startPostgres();
    const adminUrl = postgres.getConnectionUri();
    await createRoles(adminUrl);
    // Each test stands alone: the server and worker get a database migrated by the testkit; the migrate test gets its
    // own empty one.
    await adminQuery(adminUrl, "create database nido");
    await adminQuery(adminUrl, "create database nido_migrate");
    ownerUrl = databaseUrl(adminUrl, "nido");
    emptyUrl = databaseUrl(adminUrl, "nido_migrate");
    await migrate(ownerUrl);
  }, 120_000);
  afterAll(async () => {
    await postgres?.stop();
  });

  // Measured inside the container: `docker image inspect`'s Size means different things on the classic and the
  // containerd image stores (the latter adds the compressed download).
  it("is smaller than 350 MB", async () => {
    const du = await docker(["run", "--rm", "--user", "0", "--entrypoint", "du", IMAGE, "-sxb", "/"]);
    expect(du.code, du.stderr).toBe(0);
    const bytes = Number(du.stdout.split(/\s/)[0]);
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(350_000_000);
  });

  it("runs as a numeric non-root user", async () => {
    const { stdout: user } = await docker(["image", "inspect", "-f", "{{.Config.User}}", IMAGE]);
    expect(user.trim()).toMatch(/^[1-9]\d*(:[1-9]\d*)?$/);
    const id = await docker(["run", "--rm", "--entrypoint", "id", IMAGE, "-u"]);
    expect(id.stdout.trim()).not.toBe("0");
  });

  it("contains no .env files or git history", async () => {
    const found = await docker([
      "run",
      "--rm",
      "--user",
      "0",
      "--entrypoint",
      "sh",
      IMAGE,
      "-c",
      "find / -xdev \\( -name '.env' -o -name '.env.*' -o -name '.git' \\) -print 2>/dev/null",
    ]);
    expect(found.code, found.stderr).toBe(0);
    expect(found.stdout.trim()).toBe("");
  });

  it("migrate applies every migration, and running it again changes nothing", async () => {
    const env = ["-e", `MIGRATION_DATABASE_URL=${fromContainer(emptyUrl)}?sslmode=disable`];
    const first = await docker(["run", "--rm", ...HOST_GATEWAY, ...env, IMAGE, "migrate"], 120_000);
    expect(first.code, first.stderr).toBe(0);
    const applied = await queryRows<{ version: string }>(
      emptyUrl,
      "select version from public.schema_migrations order by version",
    );
    expect(applied.map((r) => r.version)).toEqual(migrationVersions());
    const second = await docker(["run", "--rm", ...HOST_GATEWAY, ...env, IMAGE, "migrate"], 120_000);
    expect(second.code, second.stderr).toBe(0);
  }, 300_000);

  it("server serves /healthz with the build's version, and the web app", async () => {
    const name = `nido-image-test-server-${process.pid}`;
    const started = await docker([
      "run",
      "-d",
      "--rm",
      "--name",
      name,
      "-p",
      "127.0.0.1::3000",
      ...HOST_GATEWAY,
      ...["-e", `DATABASE_URL=${fromContainer(appUrl(ownerUrl))}`],
      ...["-e", "S3_ENDPOINT=http://127.0.0.1:1", "-e", "S3_REGION=garage", "-e", "S3_BUCKET=nido"],
      ...["-e", "S3_ACCESS_KEY_ID=GK", "-e", "S3_SECRET_ACCESS_KEY=unused"],
      ...["-e", "PUBLIC_URL=http://localhost:3000", "-e", "OIDC_ISSUER=http://127.0.0.1:1"],
      ...["-e", "OIDC_CLIENT_ID=nido", "-e", "OIDC_CLIENT_SECRET=unused", "-e", "NIDO_ALLOWED_EMAILS=a@example.com"],
      ...["-e", "SESSION_SECRET=a-session-secret-that-is-long-enough-123"],
      IMAGE,
      "server",
    ]);
    expect(started.code, started.stderr).toBe(0);
    try {
      const { stdout: port } = await docker(["port", name, "3000/tcp"]);
      const base = `http://${port.trim().split("\n")[0]}`;
      let health: Response | undefined;
      for (let i = 0; i < 50 && !health; i++) {
        health = await fetch(`${base}/healthz`).catch(() => undefined);
        if (!health) await new Promise((r) => setTimeout(r, 200));
      }
      expect(health?.status).toBe(200);
      expect(await health?.json()).toMatchObject({ status: "ok", version: VERSION });

      for (const path of ["/", "/sign-in"]) {
        const page = await fetch(`${base}${path}`);
        expect(page.status, path).toBe(200);
        expect(page.headers.get("content-type"), path).toMatch(/^text\/html/);
        expect(await page.text(), path).toMatch(/<div id="root">/);
      }
      const manifest = await fetch(`${base}/manifest.webmanifest`);
      expect(manifest.status).toBe(200);
    } finally {
      await docker(["rm", "-f", name]);
    }
  }, 120_000);

  it("worker starts on a migrated database and stops cleanly on SIGTERM", async () => {
    const name = `nido-image-test-worker-${process.pid}`;
    const started = await docker([
      "run",
      "-d",
      "--name",
      name,
      ...HOST_GATEWAY,
      ...["-e", `DATABASE_URL=${fromContainer(appUrl(ownerUrl))}`],
      ...["-e", "S3_ENDPOINT=http://127.0.0.1:1", "-e", "S3_REGION=garage", "-e", "S3_BUCKET=nido"],
      ...["-e", "S3_ACCESS_KEY_ID=GK", "-e", "S3_SECRET_ACCESS_KEY=unused"],
      IMAGE,
      "worker",
    ]);
    expect(started.code, started.stderr).toBe(0);
    try {
      let logs = "";
      for (let i = 0; i < 50 && !logs.includes('"boot"'); i++) {
        await new Promise((r) => setTimeout(r, 200));
        logs = (await docker(["logs", name])).stdout;
      }
      expect(logs).toContain('"boot"');
      await docker(["stop", "-t", "20", name], 30_000);
      const { stdout: exitCode } = await docker(["inspect", "-f", "{{.State.ExitCode}}", name]);
      expect(exitCode.trim()).toBe("0");
    } finally {
      await docker(["rm", "-f", name]);
    }
  }, 120_000);

  it("rejects an unknown command with its usage", async () => {
    const run = await docker(["run", "--rm", IMAGE, "nope"]);
    expect(run.code).toBe(64);
    expect(run.stderr).toContain("usage: server | worker | migrate");
  });
});
