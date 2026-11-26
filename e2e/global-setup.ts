// Real-stack e2e: the dev compose stack's Postgres (database `nido_e2e`, recreated every run so your dev data is
// untouched), Garage and the mock OIDC server. Requires `pnpm dev:setup` once (it creates .env and the stack).
import { execFileSync } from "node:child_process";
import { adminQuery, createRoles, migrate } from "@nido/testkit/tooling";
import { E2E } from "./support/stack.ts";

export default async function globalSetup(): Promise<void> {
  execFileSync(
    "docker",
    [
      "compose",
      "-f",
      "../docker/compose.yaml",
      "--env-file",
      "../.env",
      "up",
      "-d",
      "--wait",
      "postgres",
      "garage",
      "oidc",
    ],
    {
      stdio: "inherit",
    },
  );
  await createRoles(E2E.adminUrl);
  await adminQuery(E2E.adminUrl, "drop database if exists nido_e2e with (force)");
  await adminQuery(E2E.adminUrl, "create database nido_e2e");
  await migrate(E2E.ownerUrl);
}
