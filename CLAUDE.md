# Nido — rules for Claude Code

Nido is our home's second brain (notes, chores, meal plans) for two people, self-hosted on a homelab k3s cluster.
TypeScript pnpm monorepo: Postgres 18, Hono, React, BlockNote. Read the docs before changing behaviour:

- `docs/prd.md` — what we build · `docs/architecture.md` — how the parts fit · `docs/adr/` — why (one file per decision)
- `docs/data-model.md` — the schema; DDL in `packages/db/migrations/`, assertions in `packages/db/test/` · `docs/qa-plan.md` — test layers
- `docs/backlog-phase-0.md`, `docs/backlog-phase-1.md` — stories with acceptance criteria
- `docs/decision-log.md` — product and engineering decisions, open follow-ups
- `docs/design/nido-strings-round1.csv` — EN/ES strings (source of truth for UI copy)
- `.claude/tracker.md` — current status of every story; update it when a story starts, finishes or is blocked

Design: the "Nido — Design System" and "Nido — Round 1 screens" claude.ai artifacts (links in `.claude/tracker.md`).

## Commands

Run from the repo root. Node 24.22.3 and pnpm come from `.nvmrc` and `packageManager`.

| Command                                    | What it does                                                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `pnpm install`                             | install deps and the git hooks                                                                                    |
| `pnpm dev:setup`                           | create `.env`, install, start the Docker dev stack, init Garage (never `pnpm setup`: built-in)                    |
| `pnpm dev`                                 | stack + server (:3000) + worker + web (:5173) with hot reload                                                     |
| `pnpm stack <compose args>`                | `docker compose` for `docker/compose.yaml`, e.g. `pnpm stack ps`, `pnpm stack logs -f postgres`                   |
| `pnpm db:migrate`                          | `dbmate up` against the dev database (`DATABASE_URL` in `.env`)                                                   |
| `pnpm db:types`                            | regenerate `packages/db/src/schema.generated.ts` from the migrations (never edit it by hand)                      |
| `pnpm check`                               | lint + typecheck + all tests with coverage gates; must pass before "done"                                         |
| `pnpm lint` / `pnpm format`                | Biome check / Biome fix + format                                                                                  |
| `pnpm typecheck`                           | `tsc --noEmit` in every package                                                                                   |
| `pnpm test`                                | Vitest: unit + integration (needs Docker)                                                                         |
| `pnpm test:coverage`                       | tests + coverage gates (domain ≥ 90% lines, rest ≥ 70%); report in `coverage/`                                    |
| `pnpm vitest run <path/to/file.test.ts>`   | one test file                                                                                                     |
| `pnpm vitest run <file> -t "<test name>"`  | one test by name (substring match)                                                                                |
| `pnpm test:unit` / `pnpm test:integration` | only unit tests (no Docker) / only integration tests (Docker)                                                     |
| `pnpm e2e`                                 | Playwright against the built web app (`e2e/`); needs browsers (`pnpm --filter @nido/e2e exec playwright install`) |
| `pnpm e2e:image`                           | the same with the browsers of the pinned Playwright image (as CI); the only mode that compares screenshots        |
| `pnpm vitest <file>`                       | watch mode while doing TDD                                                                                        |
| `pnpm image:build` / `pnpm test:image`     | build the container image `nido:local` (`docker/Dockerfile`) / run its acceptance checks (`apps/server/image/`)   |

Example: `pnpm vitest run packages/testkit/src/layering.test.ts -t "forbids any package"`.

## TDD loop (non-negotiable)

1. **Red:** write the test for the next acceptance criterion. Run it and **see it fail** for the right reason
   (an assertion, not a typo). Show the failing output.
2. **Green:** write the minimum code that makes it pass.
3. **Refactor** with the tests green, then run `pnpm check`.

Tests live next to the code as `*.test.ts`. Domain logic gets property tests (fast-check) where an invariant exists.
Randomised tests use `seededRandom(seed)` from `@nido/testkit` so a failure can be replayed; anything random in
`packages/domain` takes a `Random` parameter instead of calling `Math.random` directly.
Integration tests use real Postgres via Testcontainers; don't mock the database or repositories.
Name them `*.int.test.ts`; the `integration` project starts Postgres 18 + Garage once per run (images from
`docker/compose.yaml`), migrates a template database with dbmate, and `useTestDatabase()` from
`@nido/testkit/integration` gives each test file its own clone (about 0.1 s). Garage details come from
`inject("integration").garage`. Unit tests (`*.test.ts`) must not need Docker.

## Layering (architecture.md §4, ADR-018)

```
apps/server routes · jobs · (Phase 8) MCP ──▶ packages/app (use cases) ──▶ packages/domain (pure)
                                                     └──▶ ports ◀── adapters (db repos, BlobStore, providers…)
```

- **All business logic lives in `packages/app` use cases**: `useCase(ctx: UseCaseContext, rawInput: unknown)`,
  which parses the input with its Zod schema from `@nido/contracts` first, then does all its work inside one
  `withTx(ctx, trx => …)` and returns output parsed by its Zod schema. `withTx` sets `nido.actor_id`,
  `nido.request_id` and `nido.client` for that transaction only, so every audit row is attributed. Example:
  `packages/app/src/workspaces/create-workspace.ts`.
- Routes, jobs and MCP tools only parse transport details, build the `Actor`, call one use case and map the result
  (`ConflictError` → 409 …). **`apps/*` import `@nido/app` only**, never `@nido/db`, `pg` or `kysely` (Biome
  `noRestrictedImports` blocks it).
- Auth (ADR-008): routes read the `Actor` from `c.get("actor")` (session cookie or bearer token, one middleware) and
  guard with `requireScope("…")`; browser sessions have every scope. Web mutations go through `apiFetch` (adds
  `X-Nido`). `pnpm --filter @nido/server smoke-token` mints the smoke user's token.
- Two database roles: the **owner** runs migrations (`MIGRATION_DATABASE_URL`); the runtime connects as
  **`nido_app`** (`DATABASE_URL`), which can't change the schema or write `audit.change`. Integration tests that
  exercise use cases connect with `db.appUrl`, and use `db.url` (owner) only for fixtures and assertions.
- **`packages/domain` is pure**: no I/O, no Node APIs, no database, no HTTP. It may import `@nido/contracts`.
- `packages/contracts` holds Zod schemas shared by web and server; it imports no other workspace package.
- No package imports `apps/*`. These rules are enforced by `packages/testkit/src/layering.test.ts`; when you
  add a layer rule, add it there.
- **Every create accepts a caller-chosen id** (UUIDv7, generated by the client); repeating a create with the same
  id is idempotent.
- Ports only where there is a real second implementation or a test seam (`BlobStore`, `Clock`, `IdGenerator`,
  `EventSink`, …). Repositories are plain modules over Kysely, tested against real Postgres.
- Every request, job run and sync emits one **wide event** (`packages/app/src/telemetry`). Add what you learn with
  `currentEvent()?.set("page.id", id)` / `.inc("ops.count")` / `.time("render.ms")`; keys are lowercase and dotted.
  `db.queries`/`db.ms` and `user.id`/`client` are added automatically (database wrapper, `withTx`). Never put
  secrets, tokens or note content in events. New endpoints must add the ids they touch (`page.id`, `workspace.id`…).
- Use cases get `requestId` from `currentEvent()?.requestId` in the route, so audit rows and events share it.
- File bytes go through the `BlobStore` port (`@nido/app`): `put(stream, { workspaceId, contentType, maxBytes:
  maxUploadBytes(mime) })` → content-addressed key `<workspaceId>/<sha256>`; never buffer uploads whole. Unit tests use
  `createMemoryBlobStore()`; any new BlobStore must pass `blob-store.contract.ts`.
- Time comes from a `Clock` (`ctx.clock.now()` in jobs; `fixedClock(...)` in tests), never `new Date()` in logic, and
  is passed to SQL explicitly instead of relying on `now()` when a test needs to control it.
- Ordered lists use `keyBetween(before, after)` from `@nido/domain` (fractional keys with jitter). Keys can tie in
  theory, so queries order by `(sort_key, id)`.
- Schema changes are plain SQL migrations (dbmate) in `packages/db/migrations/`, numbered `0002_<what>.sql`,
  `0003_…` (not dbmate's timestamps), each with `-- migrate:up` and `-- migrate:down`. Expand/contract only, so the
  previous image can always run. Add schema assertions to `packages/db/test/schema-assertions.sql` (a new
  `-- T<n> …` group) or a focused `*.int.test.ts`, then run `pnpm db:types` and commit the regenerated types.
- Migrations grant to `nido_app` / `nido_readonly`; `packages/db/bootstrap/roles.sql` creates them locally.
- **Background jobs** (pg-boss, ADR-010): define with `defineJob({ name, data: zodSchema, run(ctx, data) })` in
  `packages/app`, list it in `apps/server/src/jobs/index.ts`, send with `runner.send(job, data)`. A run is one wide
  event (kind `job`, `request_id` = job id) and acts as `SYSTEM_ACTOR` (client `job`). Keep the logic in a use case.
- pg-boss's schema is migration `0002_pgboss.sql`, **generated** (`pnpm --filter @nido/db pgboss:sql`). The worker
  never migrates pg-boss. After a pg-boss upgrade, `pgboss:verify` fails: add a new migration from
  `getMigrationPlans('pgboss', <old version>)`, never edit 0002. Don't enable `persistQueueStats`, partitioned
  queues or `reindex`: they run DDL the runtime role can't.

## Web app (apps/web)

- UI copy only through i18n keys from the string table: edit `docs/design/nido-strings-round1.csv`, then
  `pnpm --filter @nido/i18n build:catalogs`. Tests fail if a catalog is out of date, a string breaks the house rules
  (ICU, «», no names, …) or the code uses a key that doesn't exist.
- Design tokens: `docs/design/tokens.json` (copy of the Design System's) → `pnpm --filter @nido/web build:tokens` →
  `src/styles/tokens.css`. Use the Tailwind classes they create (`bg-card`, `text-muted-foreground`, `text-ui`,
  `rounded-lg`, `shadow-md`); never hard-code colours or sizes. Dark mode is `.dark` on `<html>`; touch density is
  `data-density="touch"` (style it with `in-data-[density=touch]:`).
- Components follow the Design System READMEs (shadcn names and variants), icons are `lucide-react` at stroke 1.75.
  Prefer native elements (radio inputs, fieldsets, lists, buttons) over ARIA roles.
- Every story's acceptance criteria get a Playwright spec in `e2e/tests/` (tagged `@N0-13`…), locating by role and
  catalog text (`t(locale, key)` from `e2e/support/app.ts`).
- Specs import `test`/`expect` from `e2e/support/fixtures.ts`: `a11y()` runs axe (WCAG 2.2 AA); signed-in specs use
  `test.use({ storageState: AUTH.nicolas })` (sessions saved by `tests/auth.setup.ts`). Screenshots
  (`toHaveScreenshot`) run only in the pinned image (`inBrowserImage`); update baselines with
  `pnpm e2e:image --update-snapshots` and look at them before committing. No `waitForTimeout` (Biome plugin).
- CI: `.github/workflows/ci.yml`. Actions are pinned by commit SHA (look up a release ≥ 14 days old).

## Code conventions

- TypeScript strict; no `any`, no non-null `!`, no clever type-level programming. Explicit return types on
  exported functions. Zod schemas are the single source of truth for shapes; derive types with `z.infer`.
- Relative imports include the `.ts` extension (`./layering.ts`). Use `import type` for types.
- Files: `kebab-case.ts`; tests `kebab-case.test.ts`. Types and Zod schemas: `PascalCase`; functions and
  variables: `camelCase`; constants: `UPPER_SNAKE_CASE`. Database: `snake_case`.
- UI copy never lives in code: use i18n keys (`screen.camelCase`, e.g. `pageMenu.moveToTrash`), and people's names
  are always `{name}` variables. Spanish uses «», tú and sentence case.
- No `console.log` (Biome blocks it); log through the wide event. `console.error`/`console.warn` only at top level.
- `docs/` is imported planning material and is excluded from Biome; edit it deliberately and keep it current.

## Git

- **Commit or push only when Nicolás asks.** Work happens on the `dev` branch until the MVP.
- Conventional Commits: `feat(app): …`, `fix(db): …`, `test(domain): …`, `chore: …`, `docs(adr): …`. Mention the
  story id in the body (e.g. `N0-02`).
- The pre-commit hook runs Biome, typecheck and gitleaks. Never bypass it (`--no-verify`); fix the cause.
- Never commit secrets, `.env*` files or `.claude/settings.local.json`. If gitleaks flags a deliberate throwaway test
  value, add that exact value to `.gitleaks.toml` (both hex and decoded text: gitleaks decodes hex). Never use
  `gitleaks:allow` or path allowlists: they would also hide a real secret.
- A hard-to-reverse decision gets a new ADR in `docs/adr/` (next number); accepted ADRs are superseded, not edited.

## Definition of Done

Test written first and seen failing · `pnpm check` green · acceptance criteria met · wide-event fields added for
new endpoints · ADR if a hard-to-reverse decision was made · docs and `.claude/tracker.md` updated.
