// Use cases (commands and queries): the only entry point for HTTP routes, jobs and (Phase 8) MCP tools.
// Adapters in apps/* import this package, never @nido/db, pg or kysely directly (Biome noRestrictedImports).
export { createDatabase, type Database, type DatabaseOptions } from "@nido/db";
export type { Actor, Client } from "./actor.ts";
export { ConflictError } from "./errors.ts";
export { pingDatabase } from "./health.ts";
export type { UseCaseContext } from "./tx.ts";
export { createWorkspace } from "./workspaces/create-workspace.ts";
