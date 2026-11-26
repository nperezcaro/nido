# Nido — work tracker

Living status of the backlog. Update it when a story starts, finishes or gets blocked.
Status: `todo` · `doing` · `done` · `blocked` · `deferred`. Source of truth for scope: `docs/backlog-phase-0.md`, `docs/backlog-phase-1.md`.

## Inputs

Planning docs were uploaded to `~/.claude/uploads/0edf2691-05cc-48cb-bac7-9c62860bcc13/` (prd, architecture, adrs, decision-log, data-model, qa-plan, backlogs, `001_schema.sql`, `test_schema.sql`, `perf_baseline.sql`, `nido-strings-round1.csv`, `check-strings.mjs`). N0-02 copied them into `docs/` (SQL in `docs/data-model/`, strings + checker in `docs/design/`).

Design (claude.ai artifacts):

- Design System: https://claude.ai/artifact/VbZ3cr3EZQXUsk87whp8MP (`project/tokens.json`, fonts, Brand icons, component READMEs)
- Round 1 screens canvas: https://claude.ai/artifact/DS5QnyL8WWrDLPPqzVeDmz (S1–S11, 116 artboards)

## Decisions taken while working

| Date       | Decision                                                                                                                                                                                                                                                                                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-25 | Repo lives at `~/code/personal/nido` (N0-01 acceptance said `~/code/nido`).                                                                                                                                                                                                                                                                                                  |
| 2026-11-25 | Node 24.22.3 from the official tarball in `~/.local/opt/node24`, linked into `~/.local/bin`; pnpm via corepack.                                                                                                                                                                                                                                                              |
| 2026-11-25 | F6 proposed: keep only SP-1 in Phase 0; SP-4 before Phase 2, SP-2 before Phase 3, SP-3 before Phase 5. **Awaiting Nicolás.**                                                                                                                                                                                                                                                 |
| 2026-11-25 | Toolchain pins (all ≥ 14 days old via pnpm `minimumReleaseAge`): pnpm 12.23.0, TypeScript 7.0.2 (native compiler), Biome 2.6.6, Vitest 5.1.0, lefthook 2.2.2, @types/node 24.19.2.                                                                                                                                                                                           |
| 2026-11-25 | `e2e/` workspace package is created in N0-16, not N0-01. gitleaks is a system binary (8.30.1), not an npm dependency.                                                                                                                                                                                                                                                        |
| 2026-11-25 | Biome formats Markdown outside `docs/` (tables get padded); `docs/` is excluded (see below).                                                                                                                                                                                                                                                                                 |
| 2026-11-25 | `.claude/` is un-ignored in the repo `.gitignore` (the global gitignore ignores it); `settings.local.json` stays local. This tracker is committed.                                                                                                                                                                                                                           |
| 2026-11-25 | Work happens on the `dev` branch until the MVP; `main` stays at the initial commit until then.                                                                                                                                                                                                                                                                               |
| 2026-11-25 | `docs/` is imported verbatim and excluded from Biome. Only edits: `claude/data-model/` → `data-model/` (data-model.md) and `claude/i18n/` → `design/` (decision-log.md). Backlogs stay at `docs/` root because their prompt template references `docs/backlog-phase-0.md`; `docs/plans/` is for implementation plans.                                                        |
| 2026-11-25 | ADRs split into `docs/adr/0001…0018` + an index `README.md`; blank lines added between Context/Decision/Consequences.                                                                                                                                                                                                                                                        |
| 2026-11-25 | `CLAUDE.md` is also in the global gitignore; the repo un-ignores it. `.claude/settings.json` allows the pnpm check/test commands and denies `--no-verify` and force-push.                                                                                                                                                                                                    |
| 2026-11-25 | Relative imports use `.ts` extensions (`allowImportingTsExtensions`), ready for Node 24 type stripping.                                                                                                                                                                                                                                                                      |
| 2026-11-25 | First test: `packages/testkit/src/layering.test.ts` enforces the import rules of architecture.md §4 (domain pure, contracts standalone, app without HTTP/UI, nobody imports apps).                                                                                                                                                                                           |
| 2026-11-25 | F6 explained to Nicolás (recommendation: accept, with each deferred spike written as a gate before its phase). Still awaiting the decision.                                                                                                                                                                                                                                  |
| 2026-11-25 | N0-03: the setup command is `pnpm dev:setup`, not `pnpm setup` (built-in pnpm command that edits the shell profile).                                                                                                                                                                                                                                                         |
| 2026-11-25 | Dev images pinned by digest, each the newest release ≥ 14 days old: postgres 18.6-trixie, garage v2.5.0, kozea/radicale 3.9.0 (official), navikt/mock-oauth2-server 6.1.5.                                                                                                                                                                                                   |
| 2026-11-25 | Compose runs as `docker compose -f docker/compose.yaml --env-file .env` (`pnpm stack …`); with `--project-directory .` the bind mounts resolve against the repo root and break.                                                                                                                                                                                              |
| 2026-11-25 | Dev secrets in `.env.example` are deliberate low-entropy throwaways (hex of ASCII text) so they never look like real keys. Garage key is imported with a fixed id so `.env` is stable across resets.                                                                                                                                                                         |
| 2026-11-25 | Server runs on Node 24 type stripping (`node --watch src/main.ts`), no tsx/build step; `erasableSyntaxOnly` on. `/healthz` is the only route; Zod config and `/readyz` come in N0-09. The web health page is a placeholder until N0-13 (no web tests yet; jsdom + Testing Library come with N0-13).                                                                          |
| 2026-11-25 | N0-04: own fractional-key implementation in `packages/domain/src/ordering.ts` (rocicorp-style integer part + base-62 fraction, no dependency) plus a 5-digit random tail as jitter; the base key is never a prefix of the upper neighbour, so the tail can't overshoot it. `sort_key` is not unique in the schema, so N0-06 queries should order by `(sort_key, id)`.        |
| 2026-11-25 | Coverage: `@vitest/coverage-v8`; `pnpm check` runs `test:coverage` so CI (N0-16) enforces the gates. Excluded: process entrypoints (`main.ts(x)`, covered by smoke tests) and the N0-03 placeholder health page (remove the exclusion in N0-13).                                                                                                                             |
| 2026-11-26 | N0-05: Vitest projects are `unit` (`*.test.ts`, no Docker), `integration` (`*.int.test.ts`, Testcontainers global setup) and `apps/web`. Integration images are read from `docker/compose.yaml` so dev and tests share one pin. dbmate comes from its npm package (pinned static binary via `resolveBinary()`); driver is `pg` (node-postgres, what Kysely and pg-boss use). |
| 2026-11-26 | Test Postgres runs with fsync/synchronous_commit/full_page_writes off on tmpfs. Garage test container is initialised through `container.exec` (the image has no shell). `migrate()` skips an empty migrations dir (dbmate refuses it) until N0-06. Denied build scripts for cpu-features, ssh2, protobufjs (optional testcontainers deps).                                   |
| 2026-11-26 | gitleaks exceptions go in `.gitleaks.toml` as exact values (hex + decoded text, since gitleaks decodes hex), never `gitleaks:allow` or path allowlists. Verified: a different secret on the same line or another line is still caught.                                                                                                                                       |

## Phase 0

| Story | Title                                | Status | Notes                                       |
| ----- | ------------------------------------ | ------ | ------------------------------------------- |
| N0-01 | Repository and toolchain             | done   | 2026-11-25; committed on `dev`              |
| N0-02 | CLAUDE.md and docs scaffold          | done   | 2026-11-25; `5f8b35b`                       |
| N0-03 | Dev stack (Docker Compose)           | done   | 2026-11-25; `22c2da2`                       |
| N0-04 | Unit test harness + ordering (TDD)   | done   | 2026-11-25; `f887460`                       |
| N0-05 | Integration harness (Testcontainers) | done   | 2026-11-26; `82833ee`                       |
| N0-06 | Migration 0001: the data model       | next   |                                             |
| N0-07 | Roles and connection model           | todo   |                                             |
| N0-08 | Partition maintenance jobs           | todo   |                                             |
| N0-09 | Server skeleton and config           | todo   |                                             |
| N0-10 | Wide-event middleware and sink       | todo   |                                             |
| N0-11 | Worker entrypoint (pg-boss)          | todo   |                                             |
| N0-12 | BlobStore port + Garage adapter      | todo   |                                             |
| N0-13 | Web skeleton                         | todo   | needs strings CSV (have it) + Design System |
| N0-14 | Authentication with Pocket ID        | todo   | needs P-2 for prod; mock OIDC locally       |
| N0-15 | Container image                      | todo   |                                             |
| N0-16 | CI pipeline                          | todo   |                                             |
| N0-17 | Smoke suite                          | todo   |                                             |
| N0-18 | Homelab manifests                    | todo   | homelab repo; needs P-2, P-4                |
| N0-19 | deploy-nido.sh                       | todo   |                                             |
| N0-20 | Backups + weekly restore test        | todo   |                                             |
| SP-1  | BlockNote adapter spike              | todo   | must finish before Phase 1                  |
| SP-2  | Tiles spike                          | todo   | deferred if F6 accepted                     |
| SP-3  | Calendars spike                      | todo   | deferred if F6 accepted; needs P-5, P-6     |
| SP-4  | iOS Web Push spike                   | todo   | deferred if F6 accepted                     |

## Prerequisites (Nicolás)

| #   | Task                              | Status                                        |
| --- | --------------------------------- | --------------------------------------------- |
| P-1 | Private repo `nido` + GHCR        | repo exists (`nperezcaro/nido`); GHCR pending |
| P-2 | Pocket ID OIDC client             | todo                                          |
| P-3 | Camila's Pocket ID user + passkey | todo                                          |
| P-4 | GHCR pull PAT for the cluster     | todo                                          |
| P-5 | iCloud app-specific password      | todo (SP-3)                                   |
| P-6 | Google Cloud OAuth client         | todo (SP-3)                                   |

## Open follow-ups

- F2 Pocket ID `end_session_endpoint` / group restriction → N0-14
- F3 upload limits confirmation
- F5 small screen fixes (optional)
- F6 slimmer Phase 0 (see decisions)

## Log

- 2026-11-25 — Read all planning docs and both design artifacts; installed Node 24 + pnpm. Started N0-01.
- 2026-11-25 — N0-01 done: monorepo skeleton (apps/web, apps/server, 7 packages), Node pinned in `.nvmrc` + `engines` + `packageManager`, strict TS base, Biome, lefthook (biome, typecheck, gitleaks), Renovate, `.editorconfig`, exact versions. Verified: fresh copy `pnpm install && pnpm check` exits 0; a commit with a Biome error is blocked; a staged fake AWS key is blocked by gitleaks; no `^`/`~` in any package.json.
- 2026-11-25 — N0-01 committed on `dev` (8b7be5e). N0-02 done: docs imported, ADRs split, CLAUDE.md, `.claude/settings.json`, layering test (red seen, then green). `pnpm check` exits 0; the single-test command from CLAUDE.md runs one test. Not committed yet. N0-01's commit message predates the Conventional Commits rule.
- 2026-11-25 — N0-02 committed (`5f8b35b`). N0-03 done: compose stack (Postgres 18, Garage + init, Radicale, mock OIDC), `pnpm dev:setup`, `pnpm dev`, `.env.example`, Hono `/healthz` (test-first), Vite health page. Verified on a fresh copy: `pnpm dev:setup` 16 s, `pnpm dev` ready in ~4 s, page + proxied `/healthz` OK, S3 put/get with the dev key, Radicale 207/401, OIDC discovery, Postgres 18.6, server hot reload. Committed. From now on each story is committed when done (Nicolás, 2026-11-25).
- 2026-11-25 — N0-04 done: coverage gates (domain ≥ 90% lines, rest ≥ 70%, verified failing with untested domain code), `seededRandom` in testkit, `keyBetween` test-first (red seen): 10 000 random inserts keep strict order, 10 000 concurrent pairs never collide, 10 000 appends/prepends stay ≤ 12 chars. Boundary tests added after (they passed first time; they cover integer rollovers).
- 2026-11-26 — N0-05 done: integration project with Postgres 18 + Garage via Testcontainers, template DB migrated by dbmate, `useTestDatabase()` clone per file (~0.1 s; each test < 0.2 s; whole run 5 s incl. container start). Verified: unit-only runs start no containers; a probe migration is applied to clones; Garage bucket + key via admin API. `pnpm check` green, coverage 100% lines.
