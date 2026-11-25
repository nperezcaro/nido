# ADR-011 Real-time via SSE + Postgres LISTEN/NOTIFY

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Decision.** The server keeps one `LISTEN` connection and fans out to SSE clients. NOTIFY payloads carry ids only (8 KB limit); clients fetch the changed rows. A heartbeat every 25 s keeps Cloudflare from closing the stream.

**Consequences.** Works with a single replica (our case). Several replicas would still work, because each one listens.
