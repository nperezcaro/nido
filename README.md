# Nido

Our home's second brain: notes, chores and meal plans for two, self-hosted.
Product and design docs live in `docs/` (from N0-02).

## Prerequisites

- WSL (Ubuntu) with the repo in the Linux filesystem, never under `/mnt/c`.
- **Node 24.22.3** (see `.nvmrc`). Any installer works as long as `node -v` prints exactly that version.
- **pnpm** through corepack: `corepack enable pnpm`. The version comes from `packageManager` in `package.json`.
- **gitleaks** 8.x on `PATH` (the pre-commit hook scans staged changes for secrets).
- Docker (for the dev stack and integration tests, from N0-03).

## Getting started

```sh
pnpm install   # also installs the git hooks (lefthook)
pnpm check     # lint + typecheck + tests
```

| Command          | What it does                                    |
| ---------------- | ----------------------------------------------- |
| `pnpm lint`      | Biome lint + format check                       |
| `pnpm format`    | Biome fix and format                            |
| `pnpm typecheck` | `tsc --noEmit` in every package                 |
| `pnpm test`      | Vitest, all packages                            |
| `pnpm check`     | All of the above; what CI and the hooks rely on |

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
