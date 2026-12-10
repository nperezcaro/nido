// Throwaway Postgres and Garage containers (Testcontainers), using the images pinned in docker/compose.yaml.
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { composeImage, REPO_ROOT } from "./images.ts";

// Throwaway values for the test Garage (same formats as .env.example). The secret is the hex of
// "nido-test-garage-secret-key-0001"; .gitleaks.toml allows exactly this value and nothing else.
export const TEST_GARAGE = {
  rpcSecret: "6e69646f2d746573742d6761726167652d7270632d7365637265742d30303031",
  adminToken: "nido-test-admin-token",
  region: "garage",
  bucket: "nido-test",
  accessKeyId: "GK6e69646f2d746573742d6b6579",
  secretAccessKey: "6e69646f2d746573742d6761726167652d7365637265742d6b65792d30303031",
};

/** Postgres 18 tuned for throwaway data; connect as superuser `nido` to the `postgres` database. */
export function startPostgres(): Promise<StartedPostgreSqlContainer> {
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

/** Single-node Garage with the layout applied and TEST_GARAGE's bucket and key. */
export async function startGarage(): Promise<StartedTestContainer> {
  const container = await new GenericContainer(composeImage("garage"))
    .withCopyFilesToContainer([{ source: `${REPO_ROOT}docker/garage/garage.toml`, target: "/etc/garage.toml" }])
    .withEnvironment({ GARAGE_RPC_SECRET: TEST_GARAGE.rpcSecret, GARAGE_ADMIN_TOKEN: TEST_GARAGE.adminToken })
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
  await garage("key", "import", "--yes", "-n", "nido-test", TEST_GARAGE.accessKeyId, TEST_GARAGE.secretAccessKey);
  await garage("bucket", "create", TEST_GARAGE.bucket);
  await garage("bucket", "allow", "--read", "--write", "--owner", TEST_GARAGE.bucket, "--key", TEST_GARAGE.accessKeyId);
  return container;
}
