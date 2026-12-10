# ADR-010 Background jobs with pg-boss (no Redis)

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Decision.** pg-boss on the same Postgres (schema `pgboss`), run by the `worker` command. Jobs: calendar sync, reminders (scheduled per task with singleton keys), thumbnails, partition maintenance, Trash purge (30 days), blob garbage collection, error digest.

**Consequences.** One less moving part; jobs are transactional with the data where useful; job state is part of backups.
