# ADR-002 Postgres 18, SQL-first migrations, Kysely

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** The data model is central. Triggers, partitions, generated columns and composite FKs are easiest to express in SQL.

**Decision.** Postgres 18 (native `uuidv7()`). Migrations are **plain SQL files run by `dbmate`** (static binary, pinned). The application uses **Kysely**, with types generated from the live schema by `kysely-codegen`, so the database is the source of truth. No ORM.

**Consequences.** The DDL is reviewable as SQL; generated types catch drift at compile time. Migrations follow **expand/contract** (add → backfill → switch → remove in a later release) so a rollback can always run the previous image.
