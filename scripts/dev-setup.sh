#!/usr/bin/env bash
# One-time (and repeatable) local setup: `pnpm dev:setup`.
# Creates .env, installs dependencies, starts the dev stack and initialises Garage.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "setup: created .env from .env.example"
fi

pnpm install

docker compose -f docker/compose.yaml --env-file .env up -d --wait
echo "setup: dev stack is up"

set -a
# shellcheck source=/dev/null
source .env
set +a
bash docker/garage/init.sh

pnpm db:migrate
echo "setup: database migrated"

echo "setup: done. Next: pnpm dev, then open http://localhost:5173"
