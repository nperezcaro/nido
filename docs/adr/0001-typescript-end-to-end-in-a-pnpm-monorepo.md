# ADR-001 TypeScript end to end in a pnpm monorepo

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Context.** The frontend must be TypeScript (React, BlockNote). Nicolás is newer to TypeScript but values shared types; most code will be written with Claude Code.

**Decision.** TypeScript (strict mode) for web, server and worker; pnpm workspaces; Node 24 LTS pinned exactly (`.nvmrc` + `engines` + `packageManager`); Biome for lint and format; lefthook pre-commit (Biome, typecheck of changed packages, gitleaks).

**Consequences.** One language and one toolchain; API and block schemas are shared through `packages/contracts`. To keep TypeScript approachable: no clever type-level programming, Zod schemas as the single source of truth, explicit return types on exported functions.
