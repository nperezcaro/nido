# Nido — Data model v1

_Status: v1 for Phase 0. Tested: the DDL (`packages/db/migrations/0001_init.sql`) passes 66 assertions in `packages/db/test/schema-assertions.sql`. They first ran on Postgres 16 with a `uuidv7()` stand-in during planning; since N0-06 they run on Postgres 18 in the integration suite (`packages/db/src/schema.int.test.ts`)._

## 1. Principles

| Principle | Why |
|---|---|
| **Three schemas:** `app` (domain), `audit` (change history), `telemetry` (wide events) | Separate grants, backup policy and retention per concern |
| **UUIDv7 primary keys** (`uuidv7()` native in PG18); **every create accepts a caller-chosen id** (blocks, pages, tasks, events…) | Time-ordered (index-friendly); caller ids make retries idempotent (agents, flaky phones) and are a prerequisite for optimistic UI and future real-time co-editing |
| **`text` + `CHECK`** instead of `ENUM` types | Adding or removing a value is a one-line migration; no enum ALTER limitations |
| **Fractional-index `sort_key text collate "C"`** | Moving an item updates one row. `collate "C"` makes keys compare byte-wise, which fractional-indexing libraries require |
| **Adjacency list (`parent_*_id`)** for page and block trees | Unlimited nesting (indentation, toggles, tiles); read a subtree with a recursive CTE |
| **Integrity in the database where it is cheap**: composite FKs keep parent/child in the same page/workspace; assignees must be workspace members | Bugs in the app can't silently corrupt trees |
| **`props jsonb` validated per block type in the app** (shared Zod schemas), never EAV | One row per block; the schema lives with the editor code |
| **`timestamptz` everywhere + IANA `timezone`** wherever wall-clock time matters (timed task due, events, recurrence) | Correct recurrence across zones; Bogotá has no DST but Google events can |
| **Soft delete** (`deleted_at` + `deleted_by`) for pages, blocks and tasks → Trash; hard purge after 30 days | Undo and Trash for free; the Trash names who deleted what |
| **Optimistic concurrency:** `version integer` on page, block, task, event | Writes say `where id = $1 and version = $base`; 0 rows = conflict (HTTP 409) |
| **Every write transaction sets** `SET LOCAL nido.actor_id`, `nido.request_id`, `nido.client` | The audit trigger records who, which request and through which client (web, MCP agent, job…); joins audit ↔ telemetry |

## 2. Entity overview

```mermaid
erDiagram
  user_account ||--o{ workspace_member : "is member"
  workspace ||--o{ workspace_member : has
  user_account ||--o| workspace : "owns personal"
  user_account ||--o{ session : has
  workspace ||--o{ page : contains
  page ||--o{ page : "parent of"
  page ||--o{ block : contains
  block ||--o{ block : "parent of (nesting, tiles)"
  block ||--o{ block_conflict : "losing saves"
  block ||--o{ page_reference : "links to"
  page ||--o{ page_reference : "linked from"
  workspace ||--o{ blob : stores
  blob ||--o{ blob_variant : "display, thumb"
  user_account ||--o{ page_visit : "recently opened"
  workspace ||--o{ task : contains
  block |o--o| task : "embeds"
  task ||--o| task_recurrence : repeats
  task_recurrence ||--o{ task_rotation_member : rotates
  task ||--o{ task_completion : "completed as"
  user_account ||--o{ calendar_account : connects
  calendar_account ||--o{ calendar : syncs
  workspace ||--o{ calendar : "native calendars"
  calendar ||--o{ event : contains
  event ||--o{ event : "overridden instances"
  block ||--o{ habit : "habit widget"
  habit ||--o{ habit_checkin : logs
  user_account ||--o{ hydration_log : logs
  user_account ||--o{ pomodoro_session : logs
  workspace ||--o{ quote : has
  user_account ||--o{ push_subscription : has
```

## 3. Tables by area

### Identity and sharing
- **`user_account`**: one row per Pocket ID identity (`oidc_subject`). Locale `en|es`, IANA timezone, week start, theme, `preferences jsonb` (hydration goal, notification settings).
- **`session`**: server-side sessions; only the **sha256 of the cookie token** is stored.
- **`api_token`**: hashed bearer tokens for non-browser clients, with `client` (`smoke | mcp | automation`) and `scopes` (`pages:read`, `tasks:write`, …; effective rights = scopes ∩ workspace role). Used by the smoke test now and by MCP clients in Phase 8 (ADR-018).
- **`workspace`**: `shared` (Home) or `personal` (exactly one per user, enforced by a partial unique index).
- **`workspace_member`**: `owner | editor | viewer`. Permissions are per workspace only.

### Content
- **`page`**: tree via `parent_page_id`; `layout = doc | tiles`; `is_template` marks templates (Phase 3). The cover is either an upload (`cover_blob_id`) or a built-in design-system cover (`cover_preset`), never both. The cover's foreign key is deferrable, so a move to another workspace can update the page and its cover file in one transaction (`set constraints app.page_cover_blob_fk deferred`). `last_edited_at` / `last_edited_by` record the last change to the page or any of its blocks (set by every ops batch; they feed the byline «Editada por … hace …»). The audit trigger treats them, like `updated_at`, as bookkeeping: they never produce an audit row on their own. Composite FK `(workspace_id, parent_page_id)` with `ON UPDATE CASCADE`: moving a page to another workspace moves its whole subtree and its blocks in one statement (tested). Cross-workspace moves are still a domain operation, because tasks and blobs referenced by the subtree have to be re-homed too. Hard-deleting a parent sets its children's `parent_page_id` to null instead of deleting them, so the 30-day purge (which deletes due subtrees explicitly) can never take a younger page with it; restoring a page whose parent is gone puts it at the top level (M23).
- **`block`**: the unit of content. `parent_block_id` gives nesting (indentation, toggle children, tile children). The parent must be on the same page (composite FK). `plain_text` is derived by the app; `search_vector` is a generated column over `unaccent(plain_text)` with the `simple` config, so "cancion" finds "Canción" in either language.
- **`block_conflict`**: a save that lost a conflict (M10 B, M24), kept on the server for its author only: block, person, the version it was based on, and the losing `props`/`content`. At most one open copy per block and person (a newer losing save replaces it). `resolution` = `mine | theirs | block_deleted`; resolved rows are deleted after 30 days. Not audited: the losing save never reached `block`, and choosing «Usar mi versión» writes a normal, audited block update.
- **`page_reference`**: derived backlinks from `[[page]]` mentions and `page_link` blocks; rebuilt in the same transaction as the block write.
- **`blob`**: file metadata; bytes live in Garage at `storage_key`. Content-addressed dedupe per workspace (`sha256`). A file belongs to one workspace. When a page moves to another workspace, a file used only by the moved pages moves with them; a file also used by pages that stay is copied (new row, new object); if the destination already has the same content, the moved blocks point at that row. A file is deleted from Garage 30 days after its last block or cover reference is purged; restoring an older version after that shows a «file not available» placeholder. The database cap is 100 MB (Cloudflare's limit); the app enforces 30 MB for images and 95 MB for other files.
- **`blob_variant`**: derived copies of an image: `display` (WebP, 2560 px long edge) and `thumb` (400 px), with GPS location stripped. The original is kept. Deleted with its blob; not audited.
- **`page_visit`**: one row per user and page with `last_opened_at`, updated when a page opens; feeds "recently opened" in search. Not audited. Queries join workspace membership, so a page that moved to someone else's Personal workspace drops out.

#### Block types and `props` (validated by Zod in `packages/contracts`)

| type | props | content |
|---|---|---|
| `paragraph` | `{ textColor?, backgroundColor? }` | inline[] |
| `heading` | `{ level: 1\|2\|3, toggleable: boolean }` | inline[] |
| `bulleted_list_item`, `numbered_list_item`, `toggle_list_item` | `{}` (`numbered`: `start?`) | inline[] |
| `todo` | `{ checked: boolean }` | inline[] |
| `quote` | `{}` | inline[] |
| `callout` | `{ icon, color }` | inline[] |
| `divider`, `toc` | `{}` / `{ maxLevel: 1..3 }` | null |
| `code` | `{ language: 'python'\|'sql'\|'go'\|'bash'\|'rust'\|'plaintext'… }` | `[{type:'text', text}]` |
| `table` | `{ headerRow: boolean }` | `{ rows: [{ cells: inline[][] }] }` |
| `image` | `{ blobId, caption?, width?, alt? }` | null |
| `file` | `{ blobId, name }` | null |
| `bookmark` | `{ url, title?, description?, imageUrl?, siteName?, fetchedAt? }` | null |
| `equation` | `{ latex }` | null |
| `mermaid` | `{ source, view: 'code'\|'chart'\|'both' }` | null |
| `widget` | `{ kind: 'hydration'\|'pomodoro'\|'quote'\|'countdown'\|'habit', config }` | null |
| `tile` | `{ x, y, w, h, color?, title? }` (root-level only, in `tiles` pages) | null; children are blocks |
| `task` | `{ taskId }` | null |
| `page_link` | `{ pageId }` | null |

**Inline content nodes:** `text {text, styles{bold,italic,underline,strike,code,textColor,backgroundColor}}`, `link {href, content}`, `page_mention {pageId}` (from `[[`), `user_mention {userId}`, `date_mention {date}`, `equation {latex}` (inline LaTeX).

New block types need a migration to the `CHECK` list. That's deliberate: every type is a conscious addition, with its Zod schema and tests.

### Tasks (chores)
- **`task`**: a first-class entity; a to-do checkbox is just a `todo` block, not a task.
  - `assignment = 'assignee' | 'anyone'` ("either of us").
  - The assignee must be a member of the task's workspace (composite FK to `workspace_member`).
  - A task has **either** an all-day `due_date` **or** a timed `due_at` + `timezone`.
  - `block_id` points to the `task` block that embeds it in a page (optional).
  - `status = done` ⇔ `completed_at` is set.
- **`task_recurrence`**: `mode = 'schedule'` (RFC 5545 `rrule`, e.g. `FREQ=WEEKLY;BYDAY=SA`) **or** `'after_completion'` (`interval_value` + `interval_unit`, e.g. 7 days after last done). `rotate` alternates the assignee through **`task_rotation_member`** in `position` order.
- **`task_completion`**: one row per completed occurrence. **Recurring tasks roll forward** (Todoist-style): completing logs a `task_completion`, moves the due date to the next occurrence, resets `status` to `todo`, rotates the assignee if enabled, and recomputes `remind_at` from `reminder_rule`. One row per task keeps the inbox and board queries trivial; history lives in `task_completion`.

### Calendar
- **`calendar_account`**: a user's Google or iCloud connection. `credentials` is AES-256-GCM ciphertext (key from SOPS); it is never logged and is redacted from audit (tested).
- **`calendar`**: either **Nido-native** (`account_id` null, belongs to a `workspace`, visible to its members) or **synced** (`account_id` set, visible **only to `owner_id`**). v1 forces synced calendars to `read_only` (a CHECK we drop when two-way sync arrives).
- **`event`**: all-day (`start_date`/`end_date`, end exclusive) **or** timed (`start_at`/`end_at`), enforced by a CHECK. Recurring masters keep `recurrence text[]`, the raw iCal `RRULE`/`EXDATE`/`RDATE` lines (Google and CalDAV both hand these over as-is). Overridden instances point to their master via `recurring_event_id`. **Recurring events are expanded at read time** in the domain layer, so Google, iCloud and native events share one code path.

### Widgets
Widget configuration lives in the block's `props`; data that is per-user and grows over time lives in tables: **`habit`** + **`habit_checkin`** (`day` is the calendar day in the user's zone), **`hydration_log`**, **`pomodoro_session`**, **`quote`** (your own list, per workspace). Countdown needs no table.

### Notifications
**`push_subscription`**: Web Push endpoints per device (an iPhone PWA must be added to the Home Screen first). Reminders are scheduled as pg-boss jobs, so no extra table is needed.

## 4. Audit (`audit.change`)

One table, one trigger function (`audit.capture`) attached to every user-data table. Partitioned **by month**, kept **forever**.

| Column | Meaning |
|---|---|
| `table_name`, `row_pk` | e.g. `app.block`, `{"id": "…"}`; composite keys supported (`{"task_id": "…", "position": 1}`) |
| `op` | `I` / `U` / `D` |
| `old_row` | full row before the change (U, D): enough to restore |
| `changed` | I: full new row · U: only the columns that changed (new values) |
| `actor_id`, `request_id` | from `SET LOCAL nido.actor_id / nido.request_id`; `request_id` joins to `telemetry.wide_event` |
| `client` | from `SET LOCAL nido.client`: `web`, `mcp`, `job`, `sync` or `smoke` (null = manual SQL). "Everything Claude changed last night" = `where client = 'mcp' and at > …`, undone per `txid` |
| `page_id` | set by the trigger: a page row's own id, or a block's `page_id`. Indexed, so a page's history (M26, M28) is one query instead of a scan of the log |
| `txid` | `pg_current_xact_id()`: groups everything one user action changed (**the undo unit**) |

Behaviour (all tested):
- No-op updates write nothing; changes to bookkeeping columns alone (`updated_at`, `last_edited_at`, `last_edited_by`) are ignored.
- Derived or secret columns are never stored: `search_vector`, `plain_text`, `credentials`, `token_hash`.
- The app role can read the audit table but **cannot insert, update or delete** rows; only the `SECURITY DEFINER` trigger writes.
- `app.event` alone honours `SET LOCAL nido.audit = 'off'`, which the calendar sync worker uses so synced data doesn't flood the log. Every other table ignores the flag.
- Not audited: `session`, `api_token`, `push_subscription`, derived tables (`page_reference`, `page_visit`, `blob_variant`), `block_conflict`, telemetry.
- **Page history** groups a page's rows into versions: one person's changes less than 5 minutes apart (per person, so two people editing at once give two versions). Word-level highlights are computed by the app from each block's `content` before and after.
- **Undo** is a forward change: the domain layer reads the rows for a `txid` and applies the inverse operations through the normal write path, so tree, version and permission rules still hold.
- **Privacy note:** purging Trash hard-deletes rows, but their last state stays in `old_row`. Truly erasing something means also deleting its audit rows (owner role only).
- A `default` partition catches rows if monthly partitions are ever missing; the maintenance job creates partitions 3 months ahead and alerts if the default partition is not empty.

## 5. Telemetry (`telemetry.wide_event`)

- One row per HTTP request, job run, calendar sync run or client-side error.
- `kind` is `http | job | sync | client | mcp`; the client name (e.g. `claude`) goes in `attrs`.
- Key fields are promoted to columns (`ts, service, kind, name, request_id, user_id, workspace_id, outcome, status_code, duration_ms, error_type, error_message`); the full event goes in `attrs jsonb`.
- **Daily partitions**, dropped after **30 days** (`telemetry.drop_partitions_older_than`). The schema is excluded from `pg_dump`.
- **`telemetry.application_log`** is a view over `outcome = 'error'` exposing time, user, `page_id` / `block_id` / `task_id` and the `error_causes` chain (inner → outer). That's the application log you asked for, with no second logging system.

## 6. Roles

| Role | Rights |
|---|---|
| owner (migrations) | owns everything; runs `dbmate` |
| `nido_app` (server + worker) | DML on `app`; insert/select on `telemetry.wide_event`; **select only** on `audit.change` |
| `nido_readonly` (WhoDB) | select on everything **except** `session`, `api_token`, `calendar_account` |

pg-boss keeps its own schema (`pgboss`); the migration creates it as owner so the runtime role never needs `CREATE`.

## 7. Write path (how the app uses the schema)

```sql
begin;
set local nido.actor_id = '<user uuid>';
set local nido.request_id = '<request id>';
set local nido.client = 'web';          -- or 'mcp', 'job', 'sync', 'smoke'
-- for each op in the batch, e.g. block.update:
update app.block
   set content = $content, plain_text = $plain, props = $props,
       version = version + 1, updated_by = $actor
 where id = $id and page_id = $page and version = $base_version;   -- 0 rows → 409 conflict, rollback
-- rebuild page_reference rows for touched blocks
commit;
select pg_notify('page:' || $page, '{"ids":[…],"clientId":"…"}');   -- ids only (8 KB payload limit)
```

## 8. Reserved for Phase 7: collections (not migrated yet)

Kept here so tasks, the board and templates don't box us in. **Not created until Phase 7** (YAGNI).

```sql
create table app.collection (id uuid pk, workspace_id uuid not null, name text not null, icon text, ...);
create table app.collection_property (
  id uuid pk, collection_id uuid not null references app.collection on delete cascade,
  name text not null,
  type text check (type in ('text','number','select','multi_select','date','checkbox','url','person','relation')),
  config jsonb not null default '{}',   -- select options, relation target…
  sort_key text collate "C" not null);
create table app.collection_item (       -- items are pages; many-to-many (xTiles-style)
  collection_id uuid references app.collection on delete cascade,
  page_id uuid references app.page on delete cascade,
  properties jsonb not null default '{}', -- keyed by collection_property.id
  sort_key text collate "C" not null,
  primary key (collection_id, page_id));
create table app.view (
  id uuid pk, workspace_id uuid not null,
  source text check (source in ('tasks','collection','calendar')), collection_id uuid,
  kind text check (kind in ('board','table','calendar','gallery','list','timeline')),
  name text not null, config jsonb not null default '{}', sort_key text collate "C" not null);
```

## 9. Open items for later phases

- Page-level permissions (only if per-workspace ever stops being enough).
- Event overrides for "cancelled" instances: Google sometimes omits `start`; the sync stores the original start so the CHECK holds (covered by the sync spike).
- Postgres row-level security as defence in depth (v1 enforces workspace scoping in the repository layer).
- Real-time co-editing: Yjs updates would be stored per page (`page_crdt_update`), and block rows become the server-maintained projection (see ADR-005).

## 10. Performance baseline (2026-11-09)

Measured with `data-model/perf_baseline.sql`: synthetic data for about five years of heavy use (3 000 pages, 302 300 blocks, 571 763 audit rows), Postgres 16 in the planning sandbox with 256 MB of shared buffers. The homelab CPU is slower, so read these as orders of magnitude.

| Query | Time | Budget (nightly check) |
|---|---|---|
| Sidebar tree, 1 500 pages | 1 ms | 20 ms |
| Open a 500-block page | 3 ms | 30 ms |
| Open a 2 000-block page | 3 ms | 50 ms |
| Title search (trigram) | 0.6 ms | 20 ms |
| Content search, two words | 52 ms | 150 ms |
| Content search, one very common 3-letter prefix (49 000 matches, ranked) | 122 ms | 250 ms |
| Backlinks, 304 links | 2 ms | 30 ms |
| Page history, newest 2 000 changes | 1 ms | 50 ms |
| Page history, 10 400 change headers | 30 ms | 150 ms |
| Recently opened | 0.1 ms | 10 ms |
| Save 20 blocks in one transaction | 3.9 ms (1.8 ms without the audit trigger) | 50 ms |
| Save one block | 1.2 ms | 20 ms |

What this says:
- **The database is not where latency will come from.** A save costs a few milliseconds; the network path (phone → Cloudflare → tunnel → home) and the browser cost far more. No index, cache or fillfactor tuning now.
- **The audit trigger roughly doubles the cost of a write** and that is still about 2 ms per 20 blocks. It stays.
- **Search is the only query near its budget**, and only for a short, very common prefix, because every match is ranked. Rule for N1-17: titles first; content search starts at 2 characters and ranks at most the 500 most recently edited matches.
- **Storage:** an audit row averages about 900 bytes, in line with the 1–2 GB per year estimate.

Not done on purpose (revisit only with production numbers from wide events): dropping the lightly used audit indexes (`change_client_idx`, `change_actor_idx`), a lower fillfactor on `page`, an index for Trash, an index on `props->>'blobId'`, materialised page snapshots.

## Appendix: files

- `data-model/perf_baseline.sql`: synthetic data + timings of the main queries (§10)
- `packages/db/migrations/0001_init.sql`: the full DDL, migration `0001` (moved from `data-model/001_schema.sql` in N0-06)
- `packages/db/test/schema-assertions.sql`: the schema test suite, run by `packages/db/src/schema.int.test.ts` (moved from `data-model/test_schema.sql` in N0-06)
