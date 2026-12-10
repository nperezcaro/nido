# Nido — Architecture v1

_Companion to `prd.md`, `data-model.md` and `adrs.md`. The decisions behind this document are recorded as ADRs; this document shows how the parts fit together._

## 1. System context

```mermaid
flowchart LR
  subgraph Devices
    IP[iPhone PWA x2]
    PC[Windows browser]
  end
  CF[Cloudflare edge<br/>nido.perez-hc.com]
  subgraph HL["Homelab k3s · macbookpro · cpu-level v2"]
    CD[cloudflared]
    APP[nido-server<br/>API + SSE + static web]
    WK[nido-worker<br/>pg-boss jobs]
    PG[(Postgres 18)]
    GA[(Garage S3)]
    PID[Pocket ID<br/>OIDC]
  end
  subgraph macmini
    RECV[backup receiver]
  end
  R2[(Cloudflare R2<br/>off-site)]
  GOO[Google Calendar API]
  ICL[iCloud CalDAV]
  APNS[Apple Web Push]
  NTFY[ntfy]

  IP & PC --> CF --> CD --> APP
  CD --> PID
  APP --> PG & GA
  APP -. OIDC .-> PID
  WK --> PG & GA
  WK --> GOO & ICL
  WK --> APNS
  WK --> NTFY
  PG -. nightly dump .-> RECV --> R2
  GA -. nightly rclone .-> RECV
```

## 2. Building blocks

| Unit | Runs as | Responsibility |
|---|---|---|
| `apps/web` | static files served by `nido-server` | React SPA + PWA (service worker for the app shell and Web Push) |
| `apps/server` → **`server`** command | Deployment `nido-server` (1 replica) | HTTP API, SSE change streams, OIDC login, blob streaming |
| `apps/server` → **`worker`** command | Deployment `nido-worker` (1 replica) | pg-boss jobs: calendar sync, reminders, thumbnails, partition maintenance, Trash purge, error digest |
| `apps/server` → **`migrate`** command | Job before each rollout | `dbmate up` |
| Postgres 18 | Deployment, `Recreate`, local-path PVC | All state except file bytes |
| Garage | Deployment, `Recreate`, local-path PVC, single node, replication factor 1 | File bytes (S3 API, cluster-internal only) |

**One image, three commands.** Server, worker and migration share a single image, so they can never be on mismatched versions.

## 3. Monorepo layout

```
nido/
├─ apps/
│  ├─ web/                  React + Vite + TanStack Router/Query + BlockNote (shadcn) + Tailwind
│  └─ server/               Hono (HTTP + SSE), worker + migrate entrypoints
├─ packages/
│  ├─ app/                  USE CASES (commands + queries with Zod in/out schemas). The only
│  │                        entry point for HTTP routes, jobs and (Phase 8) MCP tools.
│  ├─ domain/               PURE logic, no I/O: block-tree ops, fractional keys, recurrence,
│  │                        markdown round trip, permissions, undo planning. Most TDD happens here.
│  ├─ contracts/            Zod schemas shared by web and server: API DTOs, block props,
│  │                        ops, wide-event shape, env config
│  ├─ db/                   SQL migrations (dbmate), Kysely + generated types, repositories
│  ├─ editor-adapter/       BlockNote document ↔ Nido blocks, diff → ops
│  ├─ i18n/                 EN/ES message catalogs + helpers
│  └─ testkit/              factories, Testcontainers setup, fake providers
├─ e2e/                     Playwright: full e2e (@e2e) and post-deploy smoke (@smoke)
├─ docker/                  Dockerfile, compose.yaml for dev (Postgres, Garage, Radicale, mock OIDC)
├─ docs/adr/  docs/plans/   ADRs (one file each), phase plans
├─ CLAUDE.md                rules for Claude Code (TDD loop, conventions, traps)
└─ biome.json  lefthook.yml  renovate.json  tsconfig.base.json
```

Kubernetes manifests live in the **homelab repo** under `apps/nido/`, following its conventions (SOPS secrets, exact digests, `scripts/apply.sh`).

## 4. Layering (SOLID without ceremony)

```
apps/server/http (Hono routes) ─┐
apps/server/jobs (pg-boss)      ├─▶ packages/app (use cases, Actor) ─▶ packages/domain (pure)
apps/server/mcp  (Phase 8)      │
                                │           │
                                │           ▼ ports (interfaces)
                                └──── adapters: Postgres repos · Garage BlobStore · Google/CalDAV
                                              providers · WebPush · OIDC · Clock · IdGen · EventSink
```

- Dependencies point inward; the domain imports nothing from the outer layers (Dependency Inversion).
- **Ports exist only where there is a real second implementation or a test seam** (KISS): `BlobStore`, `CalendarProvider`, `PushSender`, `EventSink`, `Clock`, `IdGenerator`, `OidcClient`. Repositories are plain modules over Kysely, tested against real Postgres rather than mocked.
- Every use case is one function with one transaction (`withTx(actor, requestId, fn)`). It sets `nido.actor_id`, `nido.request_id` and `nido.client`, which the audit trigger reads.
- **No business logic in routes, jobs or (later) MCP tools**: they parse input, build the `Actor`, call one use case and map the result (ADR-018).
- **`Actor`** = `{ userId, client: web | mcp | job | sync | smoke, clientName?, scopes }`. One auth middleware builds it from the session cookie *or* a bearer token; use cases check scopes ∩ workspace role.

## 5. Key flows

### 5.1 Editing a page (write path)

```mermaid
sequenceDiagram
  participant E as Editor (BlockNote)
  participant A as editor-adapter
  participant Q as Op queue (client)
  participant S as nido-server
  participant DB as Postgres
  participant O as Other client
  E->>A: onChange(document)
  A->>A: diff by block id → ops (insert/update/move/delete)
  A->>Q: enqueue (debounce 400 ms, coalesce per block)
  Q->>S: POST /api/pages/:id/ops {clientId, ops[], baseVersions}
  S->>DB: BEGIN; SET LOCAL actor/request; apply ops with version checks; rebuild page_reference
  alt any version mismatch
    S-->>Q: 409 + current blocks → adapter merges, shows conflict notice
  else ok
    S->>DB: COMMIT; NOTIFY page:<id> {ids, clientId}
    S-->>Q: 200 {new versions}
    DB-->>S: LISTEN fan-out
    S-->>O: SSE "blocks.changed" {ids}
    O->>S: GET changed blocks → editor updates
  end
```

- **One request in flight per page**; later ops wait in the queue. Ops are idempotent by block id + version, so retries are safe.
- **Ids and sort keys come from the client** (fractional keys with jitter), so two clients never generate colliding keys.
- Conflicts are detected per block and are rare with two users. **The first save stays**: the later save fails its version check (409) and nothing is overwritten. The server stores the rejected text in `app.block_conflict`, visible only to its author until resolved, and the client shows it under the block with «Usar mi versión» / «Mantener la de …»; choosing mine sends a fresh update against the current version. When the app goes to the background (`visibilitychange`), pending ops get one last `fetch` with `keepalive`. Remote changes to other blocks merge in without moving the cursor.

### 5.2 Reading
`GET /api/pages/:id` returns the page plus all live blocks as a flat list (fine up to thousands of blocks); the client builds the tree. Sidebar: `GET /api/workspaces/:id/tree` (pages only). Opening a page upserts `app.page_visit` (feeds "recently opened" in search). Mentions of pages the reader can't open come back as `{ locked: true }` with no title; backlinks and search filter by the reader's workspace memberships.

### 5.2b Page history
Built from `audit.change` rows found by their indexed `page_id` (the trigger records each row's page). A version is one actor's editing session: that actor's consecutive transactions less than 5 minutes apart (gaps-and-islands per actor). Word-level highlights are diffed in the app from each block's `content` before and after. The state at a version is replayed from `old_row`/`changed`. «Restaurar» computes the difference to that state and applies it through the normal ops path as one new transaction, so a restore is audited and can itself be undone.

### 5.3 Real-time today, collaboration tomorrow
SSE stream `GET /api/stream` (one per tab, subscribed to the open page and the workspace tree), with a **heartbeat every 25 s** for Cloudflare. The server holds one `LISTEN` connection and fans out. This same channel later carries presence and Yjs updates (ADR-005).

### 5.4 Sign-in
OIDC authorization code + PKCE against Pocket ID → callback → upsert `user_account` by `sub` (only emails in `NIDO_ALLOWED_EMAILS`) → on first login, create the Personal workspace and join Home → server session row + `__Host-nido_session` cookie (httpOnly, Secure, SameSite=Lax, 30-day rolling). Access is limited twice: a Pocket ID group `nido` on the client (if Pocket ID supports restricting a client to a group) and Nido's email allowlist. Sign-out uses Pocket ID's `end_session_endpoint` if its discovery document lists one; otherwise Nido only ends its own session and the menu says so. Mutations also require `Origin` to match and a custom `X-Nido` header (CSRF).

### 5.5 Files
Upload: `POST /api/blobs` streams to Garage while hashing; sha256 dedupe per workspace; limits enforced while streaming (images 30 MB, other files 95 MB). A worker job makes the `display` (WebP, 2560 px) and `thumb` (400 px) variants in `app.blob_variant`, applies EXIF rotation and strips GPS. iOS usually converts HEIC to JPEG on upload but not always, so the worker also decodes HEIC; sharp's prebuilt binaries can't, so the image needs libheif (or a WASM decoder), settled in spike SP-1. Pages show the display variant; downloads return the original. Download: `GET /api/blobs/:id` checks membership and streams from Garage with long-lived `Cache-Control` (content-addressed). Garage is **never exposed publicly**.

### 5.6 Calendar sync (Phase 5)
A per-account job every 10 minutes (plus on demand):
- **Google:** `events.list` with `syncToken` (incremental); `410 Gone` triggers a full resync.
- **iCloud:** CalDAV `sync-collection` (RFC 6578) via `tsdav`, with ETag comparison as fallback; VEVENT parsing via `ical.js`.

Events are upserted with `SET LOCAL nido.audit = 'off'`. Recurring events are expanded at read time in `packages/domain`.

### 5.7 Reminders
On write, a task's `remind_at` schedules a pg-boss job at that instant (singleton key per task, so a reschedule replaces the earlier job). The job sends Web Push to all of the assignee's subscriptions; endpoints returning 404 or 410 are pruned.

### 5.8 Agent access through MCP (Phase 8, designed now)
- **Endpoint:** `/mcp` on `nido-server` (Streamable HTTP), behind the same Cloudflare Tunnel. Each MCP tool maps 1:1 to a `packages/app` use case; tool input schemas are generated from the use case's Zod schema.
- **Auth:** Nido acts as an OAuth 2.1 **resource server** — publishes `/.well-known/oauth-protected-resource`, returns `401` with `WWW-Authenticate` pointing to it, validates audience-bound tokens. The authorization server is Pocket ID if it supports Client ID Metadata Documents (or DCR) by then; otherwise Nido brokers (issues its own scoped tokens after a Pocket ID login). Tokens map to `api_token`-style rows with `client = 'mcp'` and scopes.
- **Planned first tools:** `search`, `get_page` (markdown or blocks), `create_page` (from markdown), `append_blocks`, `replace_section`, `list_tasks`, `create_task`, `complete_task`, `get_agenda`. Resources: `nido://page/<id>`.
- **Accountability:** every agent write is audited with `client = 'mcp'` and grouped by `txid`; the UI can show "changes by Claude" with one-click undo.
- **Guardrails:** no purge/hard delete, per-token rate limits, scopes ∩ workspace role, ISO 8601 times with offsets.

## 6. Cross-cutting concerns

### 6.1 Wide events (logging)
- Hono middleware creates an event in `AsyncLocalStorage`. Code adds fields as it learns them (`evt.set('page.id', id)`, `evt.inc('ops.count')`, `evt.time('db')`).
- The `EventSink` writes **one JSON line to stdout** at the end, then queues the event for a **batched insert** into `telemetry.wide_event` (flush every 2 s or 200 events).
- If the insert fails, events are dropped and counted in the next event; logging never fails a request.
- Errors are serialised with their full `cause` chain (inner → outer), stack and code.
- Jobs and syncs emit one event per run. The browser posts unhandled errors and slow interactions to `POST /api/client-events` (rate-limited), carrying the `request_id` of the failing call when one exists.
- **Standard fields:** `ts, service, version (git sha), kind, name, request_id, client, client.name, user.id, workspace.id, page.id, block.id, task.id, outcome, status_code, duration_ms, db.queries, db.ms, error.{type,message,causes[],stack}`.
- An error digest job pushes to **ntfy** (at most one push per 15 min, listing counts by `error_type`).

### 6.2 Internationalisation
`i18next` + `react-i18next` with ICU MessageFormat (`i18next-icu`), catalogs in `packages/i18n` as one JSON file per language and screen namespace, generated from a CSV string table (key, es, en, note). Keys are camelCase by screen (`pageMenu.moveToTrash`); people's names are always variables (`{name}`), never baked into text. A test fails if a key is missing in either language. The user's locale comes from `user_account.locale`. Dates use `Intl`. The slash menu matches keywords in both languages. Search uses the `simple` config + `unaccent`, so it is language-neutral.

### 6.3 Security
- **Strict CSP:** `script-src 'self'`; Mermaid with `securityLevel: 'strict'`; KaTeX with `trust: false`.
- **SSRF guard on the bookmark fetcher:** resolve DNS, reject private, loopback, link-local and cluster CIDRs; HTTPS/HTTP only; 5 s timeout; 1 MB cap; no redirects to blocked ranges. This matters because the server sits inside the home LAN.
- **Rate limits** per user and IP on auth, upload and client-events endpoints.
- **Secrets** (DB passwords, OIDC client secret, session key, Garage keys, VAPID keys, credential-encryption key) live in SOPS in the homelab repo and are validated at boot by a Zod env schema; the process refuses to start on a bad config.
- The app's database role can't alter the schema or tamper with audit rows.

### 6.4 Configuration
12-factor environment variables, Zod-validated. The same image runs in dev, CI and prod; only the configuration differs.

## 7. Environments

| Env | Where | Notes |
|---|---|---|
| **Local** | WSL + Docker Compose | Repo in the WSL filesystem (never `/mnt/c`). Compose runs Postgres 18, Garage, Radicale (CalDAV fake) and a mock OIDC server; `pnpm dev` runs web + server with hot reload. `cloudflared tunnel --url` for iPhone testing (PWA install and push need HTTPS). |
| **CI** | GitHub Actions | Testcontainers for Postgres and Garage; Playwright against a compose stack. |
| **Prod** | Homelab k3s, namespace `nido` | Pinned to `cpu-level=v2`; exposed via the existing `homelab-k3s` tunnel. |

No staging environment (KISS). Risk is covered by expand/contract migrations, a pre-deploy backup, the post-deploy smoke test and fast rollback (re-apply the previous digest).

## 8. Delivery pipeline

```
push/PR ─▶ biome check ─▶ tsc --noEmit ─▶ vitest unit ─▶ vitest integration (Testcontainers)
        ─▶ playwright e2e (compose) ─▶ [main only] docker build ─▶ push ghcr.io/<owner>/nido:sha-<short>
        ─▶ output digest
deploy (laptop): scripts/deploy-nido.sh <digest>
        1. trigger backup Job (pg_dump + garage sync) and wait
        2. bump image digest in homelab apps/nido/ (git commit)
        3. scripts/apply.sh apps/nido  → migrate Job runs first (dbmate up), then rollout
        4. kubectl rollout status nido-server, nido-worker
        5. run smoke Job (Playwright @smoke + API checks with the smoke token) → ntfy result
rollback: deploy-nido.sh <previous digest> (migrations are expand/contract, so old code runs on the new schema)
```

Renovate (already in use) keeps base images, npm dependencies and Postgres/Garage digests current on its Saturday schedule. GitHub never holds cluster credentials.

## 9. Backups and disaster recovery

Following the homelab conventions exactly:
- **`nido-pg-backup` CronJob** (nightly, in the 03:30–04:05 window): `pg_dump -Fc --exclude-schema=telemetry`, `set -o pipefail`, size and `pg_restore --list` sanity check, upload to `recv:nido/pg/`, then `rclone check --download`. Pod label `homelab.perez-hc.com/backup-client: "true"`, `backoffLimit: 0`, wait/retry on `pg_isready` (NetworkPolicy race).
- **`nido-blob-backup` CronJob:** `rclone sync garage:nido-blobs recv:nido/blobs/` through the S3 API, never by copying Garage's data directory (it may not restore cleanly from a live copy).
- Both are added to the `APPS` list of the freshness check; the off-site R2 copy picks them up automatically.
- **`nido-restore-test` CronJob** (weekly): restore the latest dump into a throwaway Postgres pod and run `verify.sql` (schema version = expected, row counts > 0, the latest `audit.change.at` is less than 26 h before the dump, `pg_amcheck`). Also check a random sample of 20 blob keys from the dump exists in the backup set. Push to ntfy on failure, and a quiet success on Mondays.
- **Disaster recovery** follows the homelab README: rebuild the cluster → apply `apps/nido` → restore the dump → `rclone copy` the blobs back into Garage.

## 10. Quality strategy

| Layer | Tool | What | Where TDD bites |
|---|---|---|---|
| Domain unit | Vitest | tree ops, fractional keys, recurrence (property tests with fast-check), undo planning, permission rules | **Write the test first, always** |
| Contracts | Vitest | every block-props schema round-trips; invalid payloads rejected | test-first |
| Editor adapter | Vitest (jsdom) | BlockNote doc ↔ blocks; diff → minimal ops; markdown shortcut → block type | test-first |
| Integration | Vitest + Testcontainers (Postgres 18, Garage) | repositories, migrations, audit trigger (`test_schema.sql`), use cases end to end in one transaction | test-first |
| Provider contracts | Vitest | Google (recorded fixtures), CalDAV against **Radicale** in a container, Web Push against a stub | test-first |
| E2E | Playwright (Chromium + WebKit) | user journeys from the PRD acceptance criteria, desktop and iPhone viewports | per story |
| Smoke | Playwright `@smoke` + API | after every deploy: health/ready, login page renders, `GET /api/me` with the smoke token, SSE heartbeat; from Phase 1 also a page round trip (create page → write `# Hi` → read back H1 → delete) | per deploy |
| Visual | Playwright `toHaveScreenshot` in a pinned image | key states of the designed screens, desktop + iPhone, light + dark | per story (Phase 1+) |
| Accessibility | `@axe-core/playwright` | every screen the journeys visit: no serious or critical WCAG 2.2 AA finding | per story |
| Performance guards | Playwright + `perf_baseline.sql` | page open, save round trip, bundle size, main queries on 300 000 blocks | nightly |
| Production check | API probe CronJob | `/readyz`, `/api/me`, page round trip, SSE heartbeat, hourly → ntfy | Phase 1+ |

Details (Playwright setup, two-person tests, what stays manual, how Claude Code uses Playwright): **`qa-plan.md`**.

- **Coverage gates:** `packages/domain` ≥ 90% lines, everything else ≥ 70%. Gates are a floor, not a goal.
- **Definition of Done:** test written first and seen failing; CI green; Biome clean; acceptance criteria met; wide-event fields added for new endpoints; an ADR if a hard-to-reverse decision was made; docs updated.

## 11. Capacity notes

The macbookpro has 16 GB and hosts all apps. Nido's budget:
- Postgres: 512 MB request / 1 GB limit
- server: 256 / 512 MB
- worker: 256 / 768 MB (sharp)
- Garage: 128 / 256 MB

The data volume for two people is tiny (blocks well under 1 GB per year; audit roughly 1–2 GB per year).
