# Nido — Phase 0 backlog: Foundations

**Goal:** A walking skeleton in production. Both of us sign in at `https://nido.perez-hc.com` with Pocket ID and see our workspaces. Every commit is linted, tested and deployable; backups are proven by a real restore; the editor risk is settled by spike SP-1 (the tiles, calendar and push spikes run as gates before their phases; F6).

**Exit criteria (all must hold):**
1. Both users sign in (passkey via Pocket ID) and see Home + Personal in an empty shell, on desktop and on iPhone (installed PWA).
2. CI green on `main`; image published by digest; `deploy-nido.sh` deploys and the smoke Job passes.
3. Nightly Postgres + blob backups land in `recv:nido` and R2; the weekly restore test passed **3 runs in a row**, and a deliberately broken dump makes it fail and alert.
4. Spike SP-1 done, with its ADR update merged. (SP-2, SP-3 and SP-4 moved to phase gates by F6, 2026-11-26; see Spikes.)

Sizes: **S** ≈ one focused session · **M** ≈ 2–3 · **L** ≈ 4+. We'll calibrate after the first five stories rather than promise dates now.

---

## 0. Things only you can do (prerequisites)

| # | Task | Needed by |
|---|---|---|
| P-1 | Create the private GitHub repo `nido`; enable GHCR for it | N0-01 |
| P-2 | Pocket ID: create a confidential OIDC client "Nido" with redirect URIs `https://nido.perez-hc.com/auth/callback` and `http://localhost:5173/auth/callback`; save the client secret to a file for SOPS (not the chat) | N0-14, N0-18 |
| P-3 | Pocket ID: create Camila's user (verified email) and enrol her passkey | Exit criterion 1 |
| P-4 | GHCR pull credential for the cluster (fine-grained PAT, `read:packages`) saved to a file for SOPS | N0-18 |
| P-5 | iCloud app-specific password for Camila's account (for SP-3), saved to a file | SP-3 |
| P-6 | Google Cloud project + OAuth consent screen (External, **publish to production**, scope `calendar.readonly`) + OAuth client | SP-3 |

---

## Milestone A: Local walking skeleton

### N0-01 Repository and toolchain · S
Create the monorepo skeleton (layout as in `architecture.md` §3), with Node 24 LTS pinned exactly (`.nvmrc`, `engines`, `packageManager` via corepack), TypeScript strict base config, Biome, lefthook (Biome, typecheck, gitleaks), `renovate.json`, `.editorconfig`; no licence file (private repo).
**Acceptance**
- From a fresh clone in WSL (`~/code/nido`): `pnpm i && pnpm check` (lint + typecheck + test) passes.
- Committing a Biome error or a fake AWS key is blocked by the pre-commit hook.
- Every dependency version is exact (no `^`/`~`), enforced by `.npmrc` `save-exact=true`.

### N0-02 CLAUDE.md and docs scaffold · S
`CLAUDE.md` covers the TDD loop (a test must fail before implementation), commands, layering rules (domain imports no I/O; **all business logic in `packages/app` use cases — routes, jobs and future MCP tools stay thin**; every create accepts a caller-chosen id), naming, Conventional Commits, "commit/push only when asked", and how to run a single test. Import the ADRs into `docs/adr/0001…0018` and the PRD, data model and QA plan into `docs/`.
**Acceptance:** a new Claude Code session can run `pnpm check` and a single test from CLAUDE.md alone.

### N0-03 Dev stack (Docker Compose) · M
`docker/compose.yaml` runs Postgres 18, Garage (with an init script creating the key and bucket), Radicale and a mock OIDC server, all images pinned by digest. `pnpm dev` starts web (Vite) + server with hot reload; `.env.example` is documented.
**Acceptance:** fresh clone → `pnpm setup && pnpm dev` → `http://localhost:5173` shows the health page in under 10 minutes, following only the README.

## Milestone B: Test harness and database

### N0-04 Unit test harness + first domain module (TDD) · S
Vitest workspace config and coverage thresholds (domain ≥ 90%). Implement `packages/domain/ordering`: fractional keys between two keys, with jitter, test-first.
**Acceptance:** tests show 10 000 random inserts keep a strict order; two concurrent inserts between the same neighbours never collide; coverage gate enforced in CI.

### N0-05 Integration harness (Testcontainers) · M
Vitest `globalSetup` starts Postgres 18 and Garage containers, runs `dbmate up`, and each test file gets a fresh database cloned from a template database.
**Acceptance:** an integration test runs in < 2 s after warm-up; works in WSL with Docker; CI uses the same code path.

### N0-06 Migration 0001: the data model · M
Port `001_schema.sql` into `packages/db/migrations/0001_init.sql` (drop the PG16 shim) + `kysely-codegen` types. Port `test_schema.sql` into the integration suite (one `it` per assertion group).
**Acceptance:** all 66 schema assertions pass on Postgres 18; `pnpm db:types` regenerates types without a diff; `dbmate rollback` of 0001 works on an empty database.

### N0-07 Roles and connection model · S
Migrations run as the owner role, the runtime connects as `nido_app`, and `withTx(actor, requestId, fn)` sets `nido.actor_id`, `nido.request_id` and `nido.client`. Create `packages/app` with the `Actor` type and one example use case.
**Acceptance (integration):** a write through `withTx` produces an audit row carrying the actor, request id and client; the runtime role can't run DDL or write `audit.change`; a lint rule (Biome `noRestrictedImports`) stops `apps/*` from importing `packages/db` directly.

### N0-08 Partition maintenance jobs · S
Worker jobs: `audit.ensure_partitions(3)` daily, `telemetry.ensure_partitions(3)` hourly, `telemetry.drop_partitions_older_than('30 days')` daily, and an alert if `audit.change_default` has rows.
**Acceptance:** tests run with a fake clock; each job emits one wide event.

## Milestone C: Server and web skeleton

### N0-09 Server skeleton and config · S
Hono app, Zod-validated env (fail fast with a clear message), `/healthz` (liveness), `/readyz` (DB, Garage, pg-boss), graceful shutdown (drain SSE, finish in-flight requests).
**Acceptance:** a missing env var stops start-up with a list of what's wrong; `/readyz` returns 503 when Postgres is stopped.

### N0-10 Wide-event middleware and sink · M
`AsyncLocalStorage` event context, field helpers, stdout JSON line, batched insert into `telemetry.wide_event`, error serialisation with the `cause` chain, `request_id` propagation (response header `X-Request-Id`, into `withTx`). Every event carries `db.ms` and `db.queries`, and responses carry a `Server-Timing` header (total, db), so latency numbers exist from the first request.
**Acceptance (TDD):**
- Exactly one event per request, including on thrown errors.
- A nested error shows 2 causes in `application_log`.
- A request that runs 3 queries reports `db.queries = 3` and a `Server-Timing` header with `db` and `total`.
- If the sink's database is down, the request still succeeds and the next event reports `telemetry.dropped > 0`.

### N0-11 Worker entrypoint (pg-boss) · S
`worker` command; pg-boss schema created by migration; one wide event per job run; graceful stop.
**Acceptance:** a sample job runs end to end in an integration test; the worker can't start without the migration applied.

### N0-12 BlobStore port + Garage adapter · M
`BlobStore` interface (`put` stream with sha256 + size limit, `get` stream, `delete`, `exists`); in-memory fake; S3 SDK adapter for Garage; one **contract test suite** run against both.
**Acceptance:** limits are enforced while streaming (a 31 MB image and a 96 MB file are rejected); identical content stores once per workspace.

### N0-13 Web skeleton · M
Vite + React + TanStack Router/Query, Tailwind + shadcn themed from the **"Nido — Design System"** (`tokens.json` → `globals.css`, light in `:root`, dark in `.dark`; Figtree + JetBrains Mono self-hosted; `data-density="touch"` on coarse pointers), i18next EN/ES with a language switch, PWA manifest with the Brand icons (180 touch, 512 any + maskable, monochrome) + service worker (app shell), sign-in page and an empty authenticated shell with the workspace switcher; on iPhone the bottom tabs are Páginas · Buscar · Nueva.
**Acceptance (Playwright, desktop + iPhone viewport):** the switcher shows Home and Personal; switching language changes every visible string; light/dark both render with the design tokens; Lighthouse PWA "installable" passes.

### N0-14 Authentication with Pocket ID · M
OIDC code + PKCE, callback, email allowlist, upsert `user_account`, provisioning on first login (Personal workspace; Home created on the first ever login and joined by the second), session cookie (`__Host-`), logout, `GET /api/me`, CSRF (Origin + `X-Nido` header). **One auth middleware builds the `Actor` from either the cookie or a bearer token** (`api_token` with `client` + `scopes`); use cases check scopes ∩ workspace role. Smoke user gets a token with `client = 'smoke'`.
**Acceptance:**
- The same `GET /api/me` works with a cookie and with a bearer token; a token without the needed scope gets 403, and a revoked or expired token gets 401.
- E2E with mock OIDC: login → shell shows the user's name.
- A non-allowlisted email gets a friendly 403.
- A cross-origin POST is rejected.
- The second user lands in the same Home workspace.
- Sessions expire after 30 days of inactivity (fake clock). `session.last_seen_at` and `api_token.last_used_at` are written at most once every 5 minutes, so ordinary requests stay read-only on auth.
- Recorded in ADR-008: whether Pocket ID's discovery document lists an `end_session_endpoint` (sign-out wording depends on it) and whether the client can be limited to a `nido` group.

## Milestone D: Delivery pipeline and operations

### N0-15 Container image · S
Multi-stage Dockerfile on `node:24-bookworm-slim@sha256:…`; non-root numeric UID; one image with `server | worker | migrate` commands (dbmate binary included, pinned).
**Acceptance:** image < 350 MB; `docker run … migrate` applies migrations against compose Postgres; the container runs as UID ≠ 0.

### N0-16 CI pipeline · M
GitHub Actions: Biome → typecheck → unit → integration (Testcontainers) → Playwright e2e (compose; Chromium + WebKit) → on `main`, build and push `ghcr.io/<owner>/nido:sha-<short>` and print the digest. Cache pnpm store and Playwright browsers. Playwright base setup from `qa-plan.md` §1: three projects (`desktop-chromium`, `iphone-webkit`, `desktop-webkit`), sign-in once per person with `storageState`, traces and videos kept on failure, the HTML report as an artifact, `@axe-core/playwright` wired into the base fixture, screenshots rendered in the pinned Playwright image.
**Acceptance:** a PR with a failing test can't merge (branch protection); a full run takes < 15 min; a failing E2E test leaves a trace that opens in the trace viewer; the sign-in page passes the accessibility check and has screenshot baselines (desktop + iPhone, light + dark).

### N0-17 Smoke suite · S
Playwright `@smoke` + API checks using the smoke API token, confined to a dedicated "Smoke" workspace:
- `/readyz` returns 200 and the login page renders.
- `GET /api/me` with the token returns the smoke user and its Smoke workspace (proves DB + auth).
- An SSE heartbeat arrives within 30 s.

The "create page → write `# Hi` → read back → delete" round trip joins the smoke suite in Phase 1, once the pages API exists.
**Acceptance:** runs against any `BASE_URL`; packaged as a k8s Job image target.

### N0-18 Homelab manifests `apps/nido/` (homelab repo) · L
Namespace, Postgres 18 Deployment (Recreate, PVC), Garage Deployment + bootstrap Job, `nido-server` and `nido-worker` Deployments, migrate Job, Services, NetworkPolicies, SOPS secrets (DB roles, OIDC, session key, Garage keys, VAPID, credential-encryption key, GHCR pull secret, smoke token), `cpu-level In [v2]` affinity on everything, resource requests and limits (`architecture.md` §11), probes. A cloudflared ingress rule for `nido.perez-hc.com`, and the DNS route.
**Acceptance:** follows the homelab CLAUDE.md (exact digests, `apply.sh`, numeric `runAsUser`, no plaintext secrets; the pre-commit hook passes); `https://nido.perez-hc.com/readyz` returns 200.

### N0-19 `deploy-nido.sh` · S
Pre-deploy backup Job → bump digest → `apply.sh` → wait for the migrate Job → rollout status → smoke Job → ntfy summary. Exits non-zero on any failure and prints the rollback command.
**Acceptance:** deploying a deliberately broken image fails at the smoke step, and the printed rollback restores service.

### N0-20 Backups + weekly restore test · M
`nido-pg-backup` and `nido-blob-backup` CronJobs, freshness `APPS` entries, `nido-restore-test` CronJob + `verify.sql`, ntfy alerts. Apply every known trap: `pipefail`, `backoffLimit: 0`, `pg_isready` retry loop.
**Acceptance:**
- Backups visible in `recv:nido` and verified in R2 the next morning.
- The restore test passes 3 weeks in a row (exit criterion 3; it can be triggered manually to speed this up).
- A truncated dump makes the restore test fail with a high-priority push.

## Spikes (timeboxed; the output is a decision, not production code)

| # | Spike | Timebox | Question to answer → ADR |
|---|---|---|---|
| SP-1 | **BlockNote adapter** | 2 sessions | Does BlockNote round-trip our block model without loss (nesting 5+ levels, toggle headings, code with 5 languages, table, a custom callout)? Diff → minimal ops? Typing latency on iPhone with a 500-block page? Does the toolbar above the iOS keyboard (`visualViewport`) stay put on the current and previous iOS, on a real iPhone? Can the worker decode HEIC (libheif in the image or a WASM decoder)? → confirm or revise ADR-004 |
| SP-2 | **Tiles** | 1 session | Grid library (e.g. `react-grid-layout`) with 6 editor instances: performance, dragging a block between tiles, vertical stacking on iPhone → input to Phase 3 |
| SP-3 | **Calendars** | 1–2 sessions | iCloud via `tsdav` with an app-specific password: list calendars, sync-token increments, recurring VEVENT + EXDATE parsed by `ical.js`. Google: production-unverified OAuth flow, `syncToken` increments, 410 handling, cancelled overrides → confirm ADR-015 |
| SP-4 | **iOS Web Push** | 1 session | Install the PWA from a `cloudflared` quick tunnel, subscribe, receive a scheduled push while the app is closed; check behaviour after iPhone restarts → confirm reminders design |

Spikes can run in parallel with Milestones B–C. **SP-1 must finish before Phase 1 starts.**

**Phase gates (F6, decided 2026-11-26).** Only SP-1 belongs to Phase 0. Each other spike is a gate: the phase can't
start until its spike is done and the ADR update is merged.

| Gate | Spike | Before | Prerequisites that move with it |
|---|---|---|---|
| G-2 | SP-4 iOS Web Push | Phase 2 (Chores) | none |
| G-3 | SP-2 Tiles | Phase 3 (Meal planning) | none |
| G-5 | SP-3 Calendars | Phase 5 (Calendar) | P-5 (iCloud app-specific password), P-6 (Google OAuth client) |

## Suggested order

```
N0-01 → N0-02 → N0-03 → N0-04 → N0-05 → N0-06 → N0-07
                                   ├→ N0-09 → N0-10 → N0-11 → N0-08
                                   ├→ N0-12
                                   └→ N0-13 → N0-14
N0-15 → N0-16 → N0-17 → N0-18 → N0-19 → N0-20
SP-1…SP-4 alongside B–C
```

## Working a story with Claude Code

Prompt template:
> Implement **N0-xx** from `docs/backlog-phase-0.md`. Read CLAUDE.md and the referenced ADRs first. Work test-first: write the failing tests for each acceptance criterion, run them and show they fail, implement the minimum to pass, refactor, then run `pnpm check`. Add wide-event fields for any new endpoint. Don't commit; summarise what changed and anything you had to decide.

**Definition of Ready:** acceptance criteria are testable; dependencies are done; any prerequisite secrets exist in files.
**Definition of Done:** tests were written first and seen failing; `pnpm check` and CI are green; acceptance criteria met; docs and ADRs updated; for ops stories, verified on the cluster.

## Next: Phase 1 backlog
Written: see `backlog-phase-1.md` (N1-01 to N1-23). Its stories assume SP-1's outcome; revisit N1-07 and N1-14 once SP-1 reports. It includes the MCP-readiness items that belong to Phase 1 (ADR-018): the Markdown round trip in `packages/domain` with property tests, the append / insert-after-heading / replace-section commands (quick capture, F1.8b), and search results with snippets and page paths. It will also cover the Round 1 design answers: per-block conflicts where the first save stays (copy under the block), page history from the audit log, recently opened pages, locked links to private pages, moving pages between workspaces, Trash with «Eliminar para siempre», built-in covers, and image variants.
