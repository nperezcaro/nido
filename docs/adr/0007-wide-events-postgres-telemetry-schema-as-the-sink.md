# ADR-007 Wide events; Postgres `telemetry` schema as the sink

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** Wide-event logging is preferred over traditional logs. An `application_log` table was proposed.

**Decision.** One wide event per request, job run, sync run or client error. Every event goes to stdout as JSON first; a batched, non-blocking insert then writes it to `telemetry.wide_event` (daily partitions, 30-day retention, excluded from backups). `telemetry.application_log` is a view over error events. Errors go to ntfy as a digest. The sink sits behind `EventSink`, so VictoriaLogs (or similar) can replace it without code changes.

**Consequences.** Logs are queryable with SQL (and WhoDB) and joinable with `audit.change` by `request_id`, with no new infrastructure. If Postgres is down, stdout (`kubectl logs`) still has everything.
