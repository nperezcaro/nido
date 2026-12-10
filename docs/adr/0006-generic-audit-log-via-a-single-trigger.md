# ADR-006 Generic audit log via a single trigger

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** Full change history is wanted for rollback and "who changed what". Per-table `AUDIT_{table}` copies double every migration and drift.

**Decision.** One partitioned table `audit.change` (monthly partitions, kept forever) and one `SECURITY DEFINER` trigger function attached to every user-data table. It stores op, full old row, changed columns, actor, request id, client (web, mcp, job…) and txid. Derived and secret columns are redacted. Only `app.event` honours `nido.audit = 'off'` (sync worker). The app role can read but not write the audit log.

**Consequences.** Migrations never touch audit structures. **Undo = a forward compensating change** through the domain layer, grouped by txid, never a raw SQL revert. Purged content survives in the audit log unless audit rows are explicitly erased.
