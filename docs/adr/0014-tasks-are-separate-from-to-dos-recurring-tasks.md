# ADR-014 Tasks are separate from to-dos; recurring tasks roll forward

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Decision.** A `todo` block is a checkbox. A `task` is a table row with assignee or "anyone", due date, reminder and recurrence. Recurrence has two modes: `schedule` (RFC 5545 RRULE) and `after_completion` (interval). An optional rotation lists members in order. Completing a recurring task writes `task_completion` and moves the same row to its next occurrence.

**Consequences.** No shopping-list noise in the inbox; one row per task keeps the inbox and board simple; history lives in `task_completion`. The recurrence library is chosen in Phase 2 behind `packages/domain` with property tests (candidates: `rrule`, `rrule-temporal`).
