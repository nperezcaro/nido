#!/usr/bin/env bash
# Initialises the single-node dev Garage: layout, the dev access key and the bucket.
# Idempotent: safe to run on every `pnpm dev:setup`. Reads S3_* values from the environment (.env).
set -euo pipefail

: "${S3_ACCESS_KEY_ID:?set in .env}" "${S3_SECRET_ACCESS_KEY:?set in .env}" "${S3_BUCKET:?set in .env}"

garage() { docker compose -f docker/compose.yaml --env-file .env exec -T garage /garage "$@"; }

if garage status | grep -q 'NO ROLE ASSIGNED'; then
  node_id=$(garage node id -q | cut -d@ -f1)
  garage layout assign -z dev -c 1G "$node_id" >/dev/null
  garage layout apply --version 1 >/dev/null
  echo "garage: layout applied"
fi

if ! garage key info "$S3_ACCESS_KEY_ID" >/dev/null 2>&1; then
  garage key import --yes -n nido-dev "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY" >/dev/null
  echo "garage: key imported"
fi

if ! garage bucket info "$S3_BUCKET" >/dev/null 2>&1; then
  garage bucket create "$S3_BUCKET" >/dev/null
  echo "garage: bucket $S3_BUCKET created"
fi

garage bucket allow --read --write --owner "$S3_BUCKET" --key "$S3_ACCESS_KEY_ID" >/dev/null
echo "garage: ready (bucket $S3_BUCKET)"
