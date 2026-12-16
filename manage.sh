#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mode=live
if [[ "${1:-}" == test ]]; then mode="test"; shift; fi
if [[ "${1:-}" != subscribe && "${1:-}" != media ]] ||
   [[ $# -gt 1 && ! ( "$mode" == test && "$1" == subscribe && $# == 2 && "$2" == --comments ) ]]; then
  echo 'Uso: bash manage.sh [test] subscribe | media. Para incluir comentários use test subscribe --comments.'
  exit 1
fi
script=$1
shift
unset COMPOSE_PROJECT_NAME COMPOSE_FILE MANOCHAT_MODE
docker compose --env-file ".env.$mode" -p "manochat-$mode" exec -T worker node node_modules/tsx/dist/cli.mjs "scripts/$script.ts" "$@"
