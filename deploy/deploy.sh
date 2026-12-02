#!/usr/bin/env bash
# Brings the production stack up to date on the server. Run from the repo root on the VM;
# the GitHub Actions workflow runs it after every merge to main.
#
#   ./deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.prod.yml)
MODEL=$(grep -E '^OLLAMA_MODEL=' .env 2>/dev/null | cut -d= -f2- | tr -d '"\r' || true)
MODEL=${MODEL:-qwen2.5:3b}

echo "→ Building and starting containers"
"${COMPOSE[@]}" up -d --build --remove-orphans

if "${COMPOSE[@]}" ps --services --status running | grep -qx ollama; then
  echo "→ Making sure Ollama has $MODEL (downloads only the first time)"
  "${COMPOSE[@]}" exec -T ollama ollama pull "$MODEL" >/dev/null
else
  echo "→ Ollama is off (COMPOSE_PROFILES has no 'ollama'): AI uses OpenAI or the built-in fallbacks"
fi

echo "→ Waiting for the backend to report healthy"
for _ in $(seq 1 60); do
  state=$("${COMPOSE[@]}" ps --format '{{.Service}} {{.Health}}' | awk '$1=="backend"{print $2}')
  [ "$state" = "healthy" ] && break
  sleep 5
done
"${COMPOSE[@]}" ps

if [ "${state:-}" != "healthy" ]; then
  echo "✗ Backend is not healthy. Last log lines:"
  "${COMPOSE[@]}" logs --tail 50 backend
  exit 1
fi

# Old images from previous builds take gigabytes on a small disk.
docker image prune -f >/dev/null
echo "✓ Deployed $(git rev-parse --short HEAD)"
