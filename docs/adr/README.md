# Architecture Decision Records

Format: Context · Decision · Consequences. To change a decision, add a new ADR that supersedes the old one
(next number, `NNNN-title.md`) and mark the old one **Superseded by ADR-NNN**; never rewrite an accepted ADR.

| ADR                                                                          | Title                                                                             | Status   |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------- |
| [ADR-001](0001-typescript-end-to-end-in-a-pnpm-monorepo.md)                  | TypeScript end to end in a pnpm monorepo                                          | Accepted |
| [ADR-002](0002-postgres-18-sql-first-migrations-kysely.md)                   | Postgres 18, SQL-first migrations, Kysely                                         | Accepted |
| [ADR-003](0003-blocks-stored-as-rows-ops-based-write-api.md)                 | Blocks stored as rows; ops-based write API; fractional ordering                   | Accepted |
| [ADR-004](0004-blocknote-behind-an-editor-adapter.md)                        | BlockNote behind an editor adapter                                                | Accepted |
| [ADR-005](0005-no-crdt-in-v1-but-collaboration-ready.md)                     | No CRDT in v1, but collaboration-ready                                            | Accepted |
| [ADR-006](0006-generic-audit-log-via-a-single-trigger.md)                    | Generic audit log via a single trigger                                            | Accepted |
| [ADR-007](0007-wide-events-postgres-telemetry-schema-as-the-sink.md)         | Wide events; Postgres `telemetry` schema as the sink                              | Accepted |
| [ADR-008](0008-authentication-via-pocket-id-oidc-server-side-sessions.md)    | Authentication via Pocket ID (OIDC); server-side sessions                         | Accepted |
| [ADR-009](0009-garage-for-file-storage-behind-blobstore.md)                  | Garage for file storage behind `BlobStore`                                        | Accepted |
| [ADR-010](0010-background-jobs-with-pg-boss.md)                              | Background jobs with pg-boss (no Redis)                                           | Accepted |
| [ADR-011](0011-real-time-via-sse-postgres-listen-notify.md)                  | Real-time via SSE + Postgres LISTEN/NOTIFY                                        | Accepted |
| [ADR-012](0012-deploy-to-the-homelab-with-a-script-and.md)                   | Deploy to the homelab with a script and pinned digests; no staging                | Accepted |
| [ADR-013](0013-testing-strategy-tdd-with-real-infrastructure.md)             | Testing strategy: TDD with real infrastructure                                    | Accepted |
| [ADR-014](0014-tasks-are-separate-from-to-dos-recurring-tasks.md)            | Tasks are separate from to-dos; recurring tasks roll forward                      | Accepted |
| [ADR-015](0015-calendar-expand-recurrences-at-read-time-synced-calendars.md) | Calendar: expand recurrences at read time; synced calendars private and read-only | Accepted |
| [ADR-016](0016-collections.md)                                               | Collections (Proposed, deferred to Phase 7)                                       | Proposed |
| [ADR-017](0017-ui-foundation-tailwind-shadcn-ui-tokens-from-the.md)          | UI foundation: Tailwind + shadcn/ui, tokens from the Design System                | Accepted |
| [ADR-018](0018-mcp-ready-from-day-one.md)                                    | MCP-ready from day one (MCP server itself: Phase 8)                               | Accepted |
