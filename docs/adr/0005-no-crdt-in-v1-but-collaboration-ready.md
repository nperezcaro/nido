# ADR-005 No CRDT in v1, but collaboration-ready

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** Real-time co-editing is wanted later, not now.

**Decision.** v1 uses optimistic concurrency (per-block `version`) plus an SSE change stream. Rules that keep the upgrade path cheap: client-generated block ids; ops API rather than document saves; client-side fractional keys; SSE stream per page from day one; `editor-adapter` as the only place that knows the editor model.
**Upgrade path (future ADR).** Add a Yjs document per page (BlockNote supports it natively), stored as an update log + snapshot (`page_crdt_update`) and relayed over the existing stream (or WebSockets; the Cloudflare Tunnel supports both). Block rows become a **server-maintained projection** of the Yjs document, so search, backlinks, tasks and audit keep working unchanged.

**Consequences.** v1 stays simple; the migration later is additive.
