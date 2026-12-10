# Nido — Decision log

Living record of decisions made while going from idea to implementation plan.
Status: **Decided** · **Proposed** (written into the plan docs, awaiting your review) · **Open**.
Details for most engineering decisions are in `adrs.md`. Round 1 design answers are in the "Nido — Round 1 design: open questions" doc (M1–M20, N1–N12) and its part 2 (M21–M30, N13–N23).

_Last updated: 2026-11-09 (round 9: plan review, automated QA plan, data model review with a measured performance baseline)_

## Product

| # | Topic | Decision | Status |
|---|---|---|---|
| P1 | Users | Nicolás + Camila from day one (multi-user from the start) | Decided |
| P2 | Core use cases | Note-taking, chores (task planning), meal planning. Finances: out of scope, now and future | Decided |
| P3 | Page layouts | One block tree per page; `layout = doc \| tiles`. Tiles are container blocks with x/y/w/h | Decided |
| P4 | Tile layout | Snap-to grid (xTiles-like), not freeform whiteboard canvas | Decided (default accepted) |
| P5 | To-do vs task | Separate entities. To-do = checkbox block. Task = first-class entity (date, assignee, recurrence) in inbox/board/calendar | Decided |
| P6 | Board view v1 | Tasks only | Decided (default accepted) |
| P7 | Spaces | Shared "Home" (Hogar) workspace + one private workspace each; permissions per workspace only | Decided (default accepted) |
| P8 | Obsidian influence | `[[wikilinks]]`, backlinks, markdown export. No local file vault, no graph view in v1 | Decided (default accepted) |
| P9 | Devices | Web PWA first (both on iPhone). No native apps planned | Decided |
| P10 | Offline | Online-only with optimistic UI; unsent edits retried from memory while the page is open; one last send with `keepalive` when the app goes to the background; the offline banner never promises later sending (M9, M25) | Decided |
| P11 | Real-time co-editing | Not in v1, but design must make adding it later cheap (see E6) | Decided |
| P12 | Languages | English + Spanish, UI and content | Decided |
| P13 | Calendar | Nido-native events + read-only sync. Two-way sync later | Decided |
| P13a | Calendar accounts | Nicolás: Google (personal Gmail). Camila: iCloud (CalDAV, app-specific password). Each user connects their own account; synced calendars visible **only to their owner**. Nido-native events can live in the shared space | Decided |
| P14 | Quote widget | User-maintained quote list | Decided (default accepted) |
| P15 | Databases vs collections | Unified "collection": items are pages, many-to-many membership, typed properties, multiple views. Built in Phase 7; shape reserved now (ADR-016) | Proposed |
| P16 | Chore recurrence | Two modes: fixed schedule (RRULE) and "N days after last completion"; optional rotation between the two users; "either of us" chores | Decided (default accepted) |
| P17 | Meal planning shape | Start with a weekly tile-page template (one tile per day linking recipe pages). Recipe collection + auto shopping list later (needs collections) | Decided (default accepted) |
| P18 | Page templates | Needed for meal planning; part of Phase 3 | Decided |
| P19 | Phase order | 0 Foundations · 1 Notes · 2 Chores · 3 Meal planning (tiles + templates) · 4 Rich blocks · 5 Calendar · 6 Widgets · 7 Collections · 8 MCP server, each with a dogfooding gate | Proposed (PRD §4) |
| P20 | Markdown shortcut `> ` | Quote (standard Markdown / Obsidian). Toggles via `/toggle` | Proposed (PRD F1.2) |
| P21 | Toggle headings | Phase 1 (BlockNote has them built in), not Phase 4 | Proposed |
| P22 | MCP server | Phase 8: Claude and other agents read/write Nido via MCP; every agent change attributed ("by Claude") and undoable | Decided |
| P23 | Markdown round trip + quick capture | Phase 1: export **and** import, lossless for every block type; "Add to page…" append without opening the editor (F1.8, F1.8b) | Decided |
| P24 | Design System + Round 1 screens + strings | "Nido — Design System" done (offline banner uses the M9 wording); all 11 Round 1 screens on the "Nido — Round 1 screens" canvas, reviewed against the backlog; EN/ES string table delivered (364 strings) and validated clean by `design/check-strings.mjs` | Decided |
| P25 | Conflicts (M10, M24) | Detected per block; **the first save stays**; the rejected text is kept on the server for its author only (survives reload, shows on other devices) until resolved | Decided |
| P26 | Page history (M11, M26–M28) | One version per person's editing session (that person's saves < 5 min apart); word-level highlights; «Restaurar esta versión» brings back title, icon, cover and blocks (not place, subpages or Trash state), undoable. Single-block restore later | Decided |
| P27 | Links and privacy (M3, M4, M7) | Hogar pages may link to Personal pages; the other person sees a locked «Página privada» chip, never the title. Backlinks from Personal pages show only to their owner. Search covers every workspace you belong to | Decided |
| P28 | Phase 1 navigation (M6, M16) | iPhone tabs Páginas · Buscar · Nueva; Inbox, Calendar and the Tiles switch appear only in their phases (nothing shown disabled) | Decided |
| P29 | Page actions (M13–M15, M21–M23) | Moves between Hogar and Personal always confirm (both directions); «Duplicar» copies subpages, shares files, keeps links, turns copied tasks into new tasks; restoring a page whose parent is gone puts it at the top level; either of us restores or deletes forever in Hogar; export with optional subpages, `[[Title]]` links, Nido ids in front matter | Decided |
| P30 | Media (M17, M18) | Images ≤ 30 MB, files ≤ 95 MB, no per-workspace quota (ntfy alert at 20 GB in Garage); HEIC converted; display + thumbnail variants without GPS; covers = upload or built-in preset | Decided (limits adjustable) |
| P31 | Profile, settings and sign-in (M19, M20, M29) | Settings save per field, no «Guardar» button; display name edited in Nido; initials only; fixed colours (Nicolás lake blue, Camila marigold); access = Pocket ID group `nido` (if supported) + Nido allowlist; 30-day rolling sessions; sign-out wording depends on Pocket ID's `end_session_endpoint` | Decided, Pocket ID facts checked in N0-14 |
| P32 | Nice-to-haves (N1–N23) | All recommended options | Decided |
| P33 | Page byline | "Edited by {name}, {time}" shows the last person to change the page or any of its blocks (`page.last_edited_at` / `last_edited_by`) | Decided |
| P34 | Phase 1 backlog | `backlog-phase-1.md`: N1-01…N1-23 in milestones A–E. First usable build = N1-01…N1-13 + N1-17; N1-07 and N1-14 revisited after SP-1 | Proposed (review) |
| P35 | Automated QA | `qa-plan.md`: Playwright journeys tagged by story, two-person tests (two browser contexts), offline and failure injection, accessibility (axe) and screenshot checks on every PR; nightly performance and database guards; hourly API-only production check; Claude Code exploratory pass per story; Playwright's healer agent never unattended; real-iPhone checklist stays manual | Proposed (review) |

## Engineering

| # | Topic | Decision | Status |
|---|---|---|---|
| E1 | Language | TypeScript end to end, pnpm monorepo, shared Zod schemas, Node 24 LTS pinned, Biome, lefthook | Decided (ADR-001) |
| E2 | Database | Postgres 18 (native `uuidv7()`), blocks stored as rows, fractional-index `sort_key collate "C"`, adjacency-list trees | Decided (ADR-002/003) |
| E3 | Editor | BlockNote (shadcn variant) behind an adapter; confirm with spike SP-1 (also the iOS keyboard toolbar and HEIC decoding), fallback TipTap | Decided, pending SP-1 (ADR-004) |
| E4 | Practices | TDD (red → green → refactor), Biome lint/format, SOLID + KISS, ADRs in `docs/adr` | Decided |
| E5 | Logging | Wide events (one rich structured event per request / job run / sync run / client error / MCP call) | Decided |
| E6 | Collab readiness | Client-generated UUIDv7 ids, ops-based write API, client-side fractional keys, per-block `version`, SSE change stream per page from v1 | Decided (ADR-005) |
| E7 | Audit | One generic trigger-based `audit.change` table, monthly partitions, kept forever, with `client` attribution and an indexed `page_id` (page history in one query); undo = forward compensating change grouped by txid. Bookkeeping columns (`updated_at`, `last_edited_at`, `last_edited_by`) never produce an audit row on their own | Decided (ADR-006) |
| E8 | Wide-event sink | stdout JSON always + batched insert into `telemetry` schema, daily partitions, 30-day retention; `application_log` is a view | Decided (ADR-007) |
| E9 | Dev environment | Windows + WSL only, Docker Compose (Postgres 18, Garage, Radicale, mock OIDC); repo in WSL filesystem; `cloudflared` quick tunnel for iPhone testing | Decided |
| E10 | UI stack | Tailwind + shadcn/ui, Lucide icons; tokens from the Nido Design System, light + dark | Decided (ADR-017) |
| E11 | Migrations / data access | Plain SQL migrations with `dbmate`; Kysely with types generated from the DB; no ORM | Proposed (ADR-002) |
| E12 | Jobs | pg-boss on Postgres; no Redis | Proposed (ADR-010) |
| E13 | Real-time transport | SSE + Postgres LISTEN/NOTIFY, 25 s heartbeat | Proposed (ADR-011) |
| E14 | Calendar recurrence | Store masters with raw iCal lines + overrides; expand at read time | Proposed (ADR-015) |
| E15 | Data model v1 | `data-model.md` + `packages/db/migrations/0001_init.sql`, validated by **66** schema tests. Round 1 added `page_visit`, `blob_variant`, `cover_preset`, `deleted_by`, `block_conflict`, `audit.change.page_id`, `page.last_edited_at` / `last_edited_by`; purging a parent page no longer deletes its children. Round 9: the cover foreign key is deferrable (a page with an uploaded cover could not move to another workspace) | Proposed (review) |
| E16 | MCP-ready architecture | All business logic in `packages/app` use cases (routes/jobs/MCP are thin); one `Actor` from cookie or bearer token; `nido.client` attribution in audit + telemetry; caller-chosen ids on every create; scoped `api_token`; agent-friendly append/section commands; agent-shaped search/agenda queries; agent guardrails | Decided (ADR-018) |
| E17 | MCP authorization server | Nido is the OAuth 2.1 resource server. Pocket ID as authorization server if it supports CIMD/DCR by Phase 8; otherwise Nido brokers its own tokens after a Pocket ID login | Open (decide in Phase 8) |
| E18 | i18n (M30) | i18next + ICU MessageFormat (`i18next-icu`); camelCase keys by screen (`pageMenu.moveToTrash`); JSON per language and screen, generated from a CSV string table (key, es, en, note); names always `{name}`; typographic apostrophe in English; a test checks both languages have every key. Source of truth: `design/nido-strings-round1.csv`; `check-strings.mjs` (CSV + ICU parse, key style, variable parity) becomes a CI check in N1-01 | Decided |
| E19 | Performance | Baseline measured on synthetic data (3 000 pages, 300 000 blocks, 570 000 audit rows; `data-model.md` §10): reads 1–3 ms, a 20-block save 4 ms, search 50–120 ms. **No database tuning now.** Built in from the start instead: latency numbers in every wide event (`db.ms`, `db.queries`, `Server-Timing`), opening a page in one request, prefetch on hover/touch, in-memory page cache, session writes at most every 5 minutes, search capped at the 500 most recent matches. Tune only from production numbers | Proposed (review) |
| E20 | Files across workspaces | A file belongs to one workspace. On a cross-workspace move: used only by the moved pages → moves; also used by pages that stay → copied; same content already in the destination → reuse that row. Deleted from Garage 30 days after its last reference is purged | Proposed (review) |

## Hosting / ops

| # | Topic | Decision | Status |
|---|---|---|---|
| H1 | Platform | Existing 2-node k3s homelab, exposed via Cloudflare Tunnel; workloads pinned to `cpu-level=v2` (macbookpro) | Decided |
| H2 | Backups | Nightly `pg_dump` + Garage `rclone` sync following homelab pattern (recv:nido → R2 off-site), weekly automated restore test | Decided |
| H3 | Blob storage | Garage, single node on the macbookpro, replication factor 1, backed up via the S3 API; `BlobStore` interface; originals + WebP variants | Decided (ADR-009) |
| H4 | Auth | OIDC via the homelab's Pocket ID (passkeys, no passwords in Nido) | Decided (ADR-008) |
| H5 | Deploy flow | CI → GHCR (tag + digest); `deploy-nido.sh` (backup → bump → apply → migrate → smoke → ntfy) | Decided (ADR-012) |
| H6 | Alerts | Ops alerts via existing ntfy (incl. Garage over 20 GB); user notifications via Web Push (PWA on Home Screen) | Decided |
| H7 | Names | Hostname `nido.perez-hc.com`; new private GitHub repo `nido` | Decided |
| H8 | Recovery targets | RPO 24 h, RTO 4 h | Proposed (PRD §6) |
| H9 | Environments | Local + prod only; no staging | Proposed (ADR-012) |

## Open follow-ups

| # | Item | Owner | Status |
|---|---|---|---|
| F1 | Offline banner copy in the Design System: M9 wording | Nicolás, in Claude Design | **Done** |
| F2 | Check Pocket ID: `end_session_endpoint` in its discovery document, and whether a client can be restricted to a group | N0-14 | Group restriction: yes (ADR-008 addendum). `end_session_endpoint`: **yes**, the homelab instance advertises it (checked 2026-11-29), so the no-access screen offers «Cambiar de cuenta», which ends the Pocket ID session too. Nido still reads it at runtime. **Closed.** |
| F3 | Confirm the upload limits (30 MB images, 95 MB files, 20 GB alert) | Nicolás | Open |
| F4 | String table delivered as CSV (key, es, en, note), with `{name}` variables and ICU plurals | Nicolás, in Claude Design | **Done** (364 strings, 0 issues) |
| F5 | Small screen fixes: S3 shows an H4 (headings are 1–3 only); S1's no-access state names both of us (naming only the owner reveals less); `signIn.description` and `signIn.descriptionMobile` could be one string | Nicolás, in Claude Design (optional, before N1-01) | Open |
| F6 | Slimmer Phase 0? Keep only SP-1 (editor) in Phase 0; run SP-4 (push) before Phase 2, SP-2 (tiles) before Phase 3, SP-3 (calendars) before Phase 5. P-5 and P-6 move with SP-3. Gets to the first usable build sooner; the cost is learning about a calendar or push surprise later | Nicolás | **Decided 2026-11-26: yes.** Gates G-2/G-3/G-5 in `backlog-phase-0.md` |
| F7 | HTTP `QUERY` method (RFC 10008, June 2026; Hono ≥ 4.13 has `app.query()`) for reads that need a structured body: search with filters, agenda ranges, agent-shaped queries. `GET` stays for simple reads by id. Blocker to check: that `QUERY` passes browser → Cloudflare → Tunnel → Traefik → Hono (one smoke request once N0-18/N0-19 deploy). If it does, search and agenda use `QUERY`; if not, `GET` with a query string | Decide when designing search (Phase 1) | Open |
