// Vitest global setup for the `integration` project: one Postgres 18 and one Garage container per run.
// The same code runs locally (WSL + Docker) and in CI. Containers are removed by Testcontainers' reaper.
import { execFile } from "node:child_process";
import { readdirSync } from "node:fs";
import { promisify } from "node:util";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { resolveBinary } from "dbmate";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import type { TestProject } from "vitest/node";
import { adminQuery, databaseUrl } from "./database.ts";
import type { IntegrationEnv } from "./env.ts";
import { composeImage, REPO_ROOT } from "./images.ts";

const run = promisify(execFile);

const TEMPLATE_DATABASE = "nido_template";
export const MIGRATIONS_DIR = `${REPO_ROOT}packages/db/migrations`;

// Throwaway values for the test Garage (same formats as .env.example). The secret is the hex of
// "nido-test-garage-secret-key-0001", hence the gitleaks:allow marker on that line.
const GARAGE = {
  rpcSecret: "6e69646f2d746573742d6761726167652d7270632d7365637265742d30303031",
  adminToken: "nido-test-admin-token",
  region: "garage",
  bucket: "nido-test",
  accessKeyId: "GK6e69646f2d746573742d6b6579",
  secretAccessKey: "6e69646f2d746573742d6761726167652d7365637265742d6b65792d30303031", // gitleaks:allow
};

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [postgres, garage] = await Promise.all([startPostgres(), startGarage()]);

  const adminUrl = postgres.getConnectionUri();
  await adminQuery(adminUrl, `create database "${TEMPLATE_DATABASE}"`);
  await migrate(databaseUrl(adminUrl, TEMPLATE_DATABASE));

  const env: IntegrationEnv = {
    postgres: { adminUrl, templateDatabase: TEMPLATE_DATABASE },
    garage: {
      s3Url: `http://${garage.getHost()}:${garage.getMappedPort(3900)}`,
      adminUrl: `http://${garage.getHost()}:${garage.getMappedPort(3903)}`,
      adminToken: GARAGE.adminToken,
      region: GARAGE.region,
      bucket: GARAGE.bucket,
      accessKeyId: GARAGE.accessKeyId,
      secretAccessKey: GARAGE.secretAccessKey,
    },
  };
  project.provide("integration", env);

  return async () => {
    await Promise.all([postgres.stop(), garage.stop()]);
  };
}

function startPostgres(): ReturnType<PostgreSqlContainer["start"]> {
  return (
    new PostgreSqlContainer(composeImage("postgres"))
      .withDatabase("postgres")
      .withUsername("nido")
      .withPassword("nido")
      // Durability is pointless for throwaway test data; these settings make DDL and cloning much faster.
      .withCommand(["postgres", "-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"])
      .withTmpFs({ "/var/lib/postgresql": "rw" })
      .start()
  );
}

/** The migration files dbmate will apply, by version (the digits before the first "_"). */
export function migrationVersions(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql"))
    .map((file) => file.split("_")[0] ?? file)
    .sort();
}

/** Runs `dbmate up` (the pinned binary from the dbmate npm package) against the given database. */
export async function migrate(url: string): Promise<void> {
  // dbmate refuses an empty migrations directory; until N0-06 adds 0001 there is nothing to apply.
  if (migrationVersions().length === 0) return;
  const withSsl = new URL(url);
  withSsl.searchParams.set("sslmode", "disable");
  await run(resolveBinary(), [
    "--url",
    withSsl.toString(),
    "--migrations-dir",
    MIGRATIONS_DIR,
    "--no-dump-schema",
    "up",
  ]);
}

async function startGarage(): Promise<StartedTestContainer> {
  const container = await new GenericContainer(composeImage("garage"))
    .withCopyFilesToContainer([{ source: `${REPO_ROOT}docker/garage/garage.toml`, target: "/etc/garage.toml" }])
    .withEnvironment({ GARAGE_RPC_SECRET: GARAGE.rpcSecret, GARAGE_ADMIN_TOKEN: GARAGE.adminToken })
    .withExposedPorts(3900, 3903)
    // The image has no shell, so wait on the admin API answering at all (it is 503 until the layout exists).
    .withWaitStrategy(Wait.forHttp("/health", 3903).forStatusCodeMatching(() => true))
    .start();

  const garage = async (...args: string[]): Promise<string> => {
    const result = await container.exec(["/garage", ...args]);
    if (result.exitCode !== 0) throw new Error(`garage ${args.join(" ")} failed: ${result.output}`);
    return result.output;
  };

  const nodeId = (await garage("node", "id", "-q")).trim().split("@")[0] ?? "";
  await garage("layout", "assign", "-z", "test", "-c", "1G", nodeId);
  await garage("layout", "apply", "--version", "1");
  await garage("key", "import", "--yes", "-n", "nido-test", GARAGE.accessKeyId, GARAGE.secretAccessKey);
  await garage("bucket", "create", GARAGE.bucket);
  await garage("bucket", "allow", "--read", "--write", "--owner", GARAGE.bucket, "--key", GARAGE.accessKeyId);
  return container;
}
