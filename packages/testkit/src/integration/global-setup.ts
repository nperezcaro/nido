// Vitest global setup for the `integration` project: one Postgres 18 and one Garage container per run.
// The same code runs locally (WSL + Docker) and in CI. Containers are removed by Testcontainers' reaper.
import type { TestProject } from "vitest/node";
import { startGarage, startPostgres, TEST_GARAGE } from "./containers.ts";
import { migrate } from "./dbmate.ts";
import type { IntegrationEnv } from "./env.ts";
import { adminQuery, createRoles, databaseUrl } from "./postgres.ts";

const TEMPLATE_DATABASE = "nido_template";

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const [postgres, garage] = await Promise.all([startPostgres(), startGarage()]);

  const adminUrl = postgres.getConnectionUri();
  await createRoles(adminUrl);
  await adminQuery(adminUrl, `create database "${TEMPLATE_DATABASE}"`);
  await migrate(databaseUrl(adminUrl, TEMPLATE_DATABASE));

  const env: IntegrationEnv = {
    postgres: { adminUrl, templateDatabase: TEMPLATE_DATABASE },
    garage: {
      s3Url: `http://${garage.getHost()}:${garage.getMappedPort(3900)}`,
      adminUrl: `http://${garage.getHost()}:${garage.getMappedPort(3903)}`,
      adminToken: TEST_GARAGE.adminToken,
      region: TEST_GARAGE.region,
      bucket: TEST_GARAGE.bucket,
      accessKeyId: TEST_GARAGE.accessKeyId,
      secretAccessKey: TEST_GARAGE.secretAccessKey,
    },
  };
  project.provide("integration", env);

  return async () => {
    await Promise.all([postgres.stop(), garage.stop()]);
  };
}
