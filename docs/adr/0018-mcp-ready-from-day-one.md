# ADR-018 MCP-ready from day one (MCP server itself: Phase 8)

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** We want to expose Nido to AI agents (Claude and others) through the Model Context Protocol later. Under the current MCP spec (2026-07-28), a remote MCP server is an **OAuth 2.1 resource server**: it publishes Protected Resource Metadata (RFC 9728), accepts tokens bound to it (RFC 8707), and clients register preferably through **Client ID Metadata Documents**; Dynamic Client Registration is deprecated. Retrofitting agent access onto an app built only for browser sessions is expensive.

**Decision.** Ten rules from Phase 0 onwards:

1. **All business logic lives in `packages/app`** (commands and queries, each with a Zod input and output schema). HTTP routes, jobs and the future MCP server are thin adapters; no logic in routes.
2. **One `Actor`** — `{ userId, client: 'web'|'mcp'|'job'|'sync'|'smoke', clientName?, scopes }` — resolved by a single auth middleware from either the session cookie or a bearer token, and passed to every use case.
3. **Client attribution**: `withTx(actor, …)` also sets `nido.client`; `audit.change.client` records it, and wide events carry `client` (`kind = 'mcp'` exists). "Show / undo everything an agent did" is one query, grouped by `txid`.
4. **Markdown round trip** in `packages/domain`: `toMarkdown(blocks)` and `fromMarkdown(md)` with Nido extensions (`> [!note]` callouts, `<details>` toggles, `- [ ]` to-dos, `[[Page]]` mentions, `$…$`/`$$` equations, mermaid code fences, task blocks as `- [ ] … {task:<id>}`). Property-tested: blocks → md → blocks is lossless for every supported type.
5. **Caller-chosen ids for every create** (pages, blocks, tasks, events, quotes…): repeated requests with the same id are idempotent, so agent retries never duplicate.
6. **Agent-friendly write commands** next to version-checked ops: `appendBlocks(page|block)`, `insertAfterHeading(page, heading)`, `replaceSection(page, heading, markdown)`. Appends need no base version; section replacement checks the section's versions.
7. **Scoped tokens**: `api_token` has `client` and `scopes` (`pages:read`, `pages:write`, `tasks:read`, `tasks:write`, `calendar:read`, …); the effective permission is scopes ∩ workspace role.
8. **Agent-shaped queries**: search returns snippets + ids + page path; pages resolvable by id, title or path; agenda query (tasks + events + chores for a range).
9. **Guardrails**: agents can soft-delete but never purge Trash or delete workspaces; per-token rate limits; all times ISO 8601 with offset, in the user's zone; recurrence accepted as RRULE and described back in EN/ES.
10. **Auth server choice deferred, port ready**: if Pocket ID supports CIMD (or DCR) when we build Phase 8, it is the authorization server; otherwise Nido brokers — it issues its own MCP access tokens after a normal Pocket ID login. Either way the MCP endpoint (`/mcp`, Streamable HTTP, same server) only validates tokens.

**Consequences.** Points 1–3, 5 and 7 cost minutes now (schema + middleware, already tested: `test_schema.sql` T14). Points 4, 6 and 8 land in Phase 1 because the web app needs them anyway (export/import, quick-add, search). Phase 8 becomes "write the adapter", not "re-architect".
