#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
unset DATABASE_URL TEST_DATABASE_URL IG_ACCESS_TOKEN META_APP_SECRET MANOCHAT_API_TOKEN
unset MANOCHAT_MODE LLM_API_KEY LLM_MODEL LLM_BASE_URL LLM_INTENT_PROMPT LLM_MODERATION_PROMPT
container="manochat-test-$(openssl rand -hex 6)"
POSTGRES_PASSWORD=$(openssl rand -hex 32)
export POSTGRES_PASSWORD
docker run --rm -d --name "$container" -e POSTGRES_PASSWORD -e POSTGRES_DB=manochat_test \
  --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 postgres:17-alpine >/dev/null
trap 'docker rm -f -v "$container" >/dev/null 2>&1 || true' EXIT
port=$(docker port "$container" 5432/tcp | cut -d: -f2)
[[ "$port" =~ ^[0-9]+$ ]]
export TEST_DATABASE_URL="postgres://postgres:$POSTGRES_PASSWORD@127.0.0.1:$port/manochat_test"
for ((i=0;i<60;i++)); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d manochat_test >/dev/null 2>&1; then
    DATABASE_URL="$TEST_DATABASE_URL" npm run db:migrate
    npm run test:integration
    exit 0
  fi
  sleep 1
done
echo "O banco de testes não iniciou."
exit 1
