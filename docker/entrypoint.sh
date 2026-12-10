#!/bin/sh
# One image, three commands (architecture.md §2): `server` (HTTP API + web app), `worker` (pg-boss jobs) and
# `migrate` (dbmate up, run as a Job before each rollout with the owner role's MIGRATION_DATABASE_URL).
# `exec` makes the process PID 1, so it receives SIGTERM directly and shuts down gracefully.
set -eu

case "${1:-}" in
  server) exec node apps/server/src/main.ts ;;
  worker) exec node apps/server/src/worker.ts ;;
  migrate)
    exec dbmate --env MIGRATION_DATABASE_URL --migrations-dir packages/db/migrations --no-dump-schema \
      --wait --wait-timeout 60s up
    ;;
  *)
    echo "usage: server | worker | migrate" >&2
    exit 64
    ;;
esac
