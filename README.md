# Nido

Our home's second brain: notes, chores and meal plans for two, self-hosted.
Product and design docs live in `docs/` (from N0-02).

## Prerequisites

- WSL (Ubuntu) with the repo in the Linux filesystem, never under `/mnt/c`.
- **Node 24.22.3** (see `.nvmrc`). Any installer works as long as `node -v` prints exactly that version.
- **pnpm** through corepack: `corepack enable pnpm`. The version comes from `packageManager` in `package.json`.
- **gitleaks** 8.x on `PATH` (the pre-commit hook scans staged changes for secrets).
- Docker with Compose v2 (Docker Desktop's WSL integration or Docker Engine inside WSL).
- For `pnpm e2e`: Playwright's browsers (`pnpm --filter @nido/e2e exec playwright install chromium webkit`) and, once,
  WebKit's system libraries (`sudo pnpm --filter @nido/e2e exec playwright install-deps webkit`).

## Getting started

From a fresh clone:

```sh
pnpm dev:setup   # creates .env, installs deps + git hooks, starts the dev stack, initialises Garage, migrates
pnpm dev         # server (http://localhost:3000), worker and web (http://localhost:5173), all with hot reload
```

Open http://localhost:5173: the page says **Server: ok**. `pnpm dev:setup` is safe to run again at any time.
(It is not `pnpm setup`: that name is a built-in pnpm command that edits your shell profile.)

### Dev stack

`docker/compose.yaml` runs these services, all bound to `127.0.0.1`. Ports and dev credentials are in `.env`
(copied from the commented `.env.example`).

| Service   | Port       | What for                                                                        |
| --------- | ---------- | ------------------------------------------------------------------------------- |
| Postgres  | 5432       | the database (`nido` / `nido`)                                                  |
| Garage    | 3900, 3903 | S3 blob store (bucket `nido-blobs`) and its admin API                           |
| Radicale  | 5232       | CalDAV fake for calendar tests (users in `docker/radicale/users`)               |
| Mock OIDC | 8080       | stands in for Pocket ID; issuer `http://localhost:8080/pocket-id`, any username |

`pnpm stack <command>` runs `docker compose` for this stack: `pnpm stack ps`, `pnpm stack logs -f garage`,
`pnpm stack down` (stop) or `pnpm stack down -v` (stop and delete all local data).

## Commands

| Command              | What it does                                                    |
| -------------------- | --------------------------------------------------------------- |
| `pnpm dev:setup`     | first-time (and repeatable) local setup                         |
| `pnpm dev`           | start the stack, the server, the worker and the web app         |
| `pnpm stack …`       | `docker compose` for the dev stack                              |
| `pnpm db:migrate`    | apply pending migrations to the dev database                    |
| `pnpm db:types`      | regenerate Kysely types from the migrations (needs Docker)      |
| `pnpm lint`          | Biome lint + format check                                       |
| `pnpm format`        | Biome fix and format                                            |
| `pnpm typecheck`     | `tsc --noEmit` in every package                                 |
| `pnpm test`          | Vitest: unit + integration (integration needs Docker)           |
| `pnpm test:unit`     | unit tests only, no Docker                                      |
| `pnpm e2e`           | Playwright acceptance tests against the built web app           |
| `pnpm test:coverage` | tests + coverage gates (domain ≥ 90%, rest ≥ 70%)               |
| `pnpm check`         | lint + typecheck + tests with coverage gates; what CI relies on |

## Layout

```
apps/web            React SPA + PWA
apps/server         Hono API + SSE; worker and migrate entrypoints
packages/app        use cases: the only entry point for routes, jobs and MCP tools
packages/domain     pure logic, no I/O
packages/contracts  Zod schemas shared by web and server
packages/db         SQL migrations, Kysely types, repositories
packages/editor-adapter  BlockNote <-> Nido blocks
packages/i18n       EN/ES catalogs
packages/testkit    factories, Testcontainers, fakes
```

## Dependency rules

- Every version is exact (`saveExact` in `pnpm-workspace.yaml`); no `^` or `~`.
- New versions must be at least 14 days old (`minimumReleaseAge`), and Renovate follows the same rule.
- Dependency build scripts are opt-in (`allowBuilds` in `pnpm-workspace.yaml`).
