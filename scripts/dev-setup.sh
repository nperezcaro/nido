#!/usr/bin/env bash
# One-time (and repeatable) local setup: `pnpm dev:setup`.
# Creates .env, installs dependencies, starts the dev stack and initialises Garage.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "setup: created .env from .env.example"
else
  # New settings added to .env.example since .env was created: append them (existing values are left alone).
  while IFS= read -r line; do
    key="${line%%=*}"
    if [[ "$line" =~ ^[A-Z0-9_]+= ]] && ! grep -q "^${key}=" .env; then
      echo "$line" >> .env
      echo "setup: added ${key} to .env"
    fi
  done < .env.example
fi

pnpm install

docker compose -f docker/compose.yaml --env-file .env up -d --wait
echo "setup: dev stack is up"

set -a
# shellcheck source=/dev/null
source .env
set +a
bash docker/garage/init.sh

# Roles the migrations grant to, plus local-only logins for the runtime roles (idempotent).
cat packages/db/bootstrap/roles.sql packages/db/bootstrap/local-logins.sql |
  docker compose -f docker/compose.yaml --env-file .env exec -T postgres psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"
echo "setup: roles ready"

pnpm db:migrate
echo "setup: database migrated"

echo "setup: done. Next: pnpm dev, then open http://localhost:5173"
