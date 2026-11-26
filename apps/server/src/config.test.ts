import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config.ts";

const valid = {
  DATABASE_URL: "postgres://nido_app:secret-db-password@localhost:5432/nido",
  S3_ENDPOINT: "http://localhost:3900",
  S3_REGION: "garage",
  S3_BUCKET: "nido-blobs",
  S3_ACCESS_KEY_ID: "GKabc",
  S3_SECRET_ACCESS_KEY: "secret-s3-key",
};

const errorOf = (env: Record<string, string | undefined>): ConfigError => {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("expected loadConfig to throw");
};

describe("loadConfig", () => {
  it("reads a valid environment, with defaults for the optional values", () => {
    expect(loadConfig(valid)).toEqual({
      version: "dev",
      port: 3000,
      shutdownGraceMs: 10_000,
      databaseUrl: valid.DATABASE_URL,
      s3: {
        endpoint: valid.S3_ENDPOINT,
        region: "garage",
        bucket: "nido-blobs",
        accessKeyId: "GKabc",
        secretAccessKey: "secret-s3-key",
      },
    });
  });

  it("parses numbers from strings", () => {
    expect(loadConfig({ ...valid, SERVER_PORT: "8081", SHUTDOWN_GRACE_MS: "500" })).toMatchObject({
      port: 8081,
      shutdownGraceMs: 500,
    });
  });

  it("lists every missing variable at once", () => {
    const error = errorOf({});
    expect(error.problems).toEqual([
      "DATABASE_URL is missing",
      "S3_ENDPOINT is missing",
      "S3_REGION is missing",
      "S3_BUCKET is missing",
      "S3_ACCESS_KEY_ID is missing",
      "S3_SECRET_ACCESS_KEY is missing",
    ]);
    expect(error.message).toContain("DATABASE_URL is missing");
  });

  it("explains invalid values without printing them", () => {
    const error = errorOf({ ...valid, DATABASE_URL: "mysql://root:hunter2@db/nido", SERVER_PORT: "99999" });
    expect(error.problems.map((p) => p.split(" ")[0]).sort()).toEqual(["DATABASE_URL", "SERVER_PORT"]);
    expect(error.message).not.toContain("hunter2");
    expect(error.message).not.toContain("99999");
  });

  it("treats empty strings as missing", () => {
    expect(errorOf({ ...valid, S3_BUCKET: "" }).problems).toEqual(["S3_BUCKET is missing"]);
  });
});
