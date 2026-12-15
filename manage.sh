#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
case "${1:-}" in
  subscribe|media)
    docker compose --env-file .env.live -p manochat-live exec -T worker node node_modules/tsx/dist/cli.mjs "scripts/$1.ts"
    ;;
  *) echo "Uso: bash manage.sh subscribe | media"; exit 1 ;;
esac
