# ADR-012 Deploy to the homelab with a script and pinned digests; no staging

_Status: **Accepted** · Imported from the planning `adrs.md` (2026-11-25)._

**Decision.** CI publishes `ghcr.io/<owner>/nido:sha-<short>`. `scripts/deploy-nido.sh <digest>` (homelab repo) takes a backup, bumps the digest, runs `apply.sh`, waits for the migration Job and the rollout, runs the smoke Job and reports to ntfy. All workloads use node affinity `cpu-level In [v2]`. No staging environment.

**Consequences.** Matches the homelab conventions (exact pins, SOPS, manual apply, Renovate on Saturdays for dependencies). Rollback means re-deploying the previous digest.
