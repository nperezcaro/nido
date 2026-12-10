// What the integration global setup hands to every test file through Vitest's provide/inject.

export interface IntegrationEnv {
  postgres: {
    /** Superuser connection to the `postgres` maintenance database; used to create and drop test databases. */
    adminUrl: string;
    /** Migrated database that every test database is cloned from. */
    templateDatabase: string;
  };
  garage: {
    s3Url: string;
    adminUrl: string;
    adminToken: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    integration: IntegrationEnv;
  }
}
