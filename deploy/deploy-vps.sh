#!/usr/bin/env bash
set -euo pipefail

# One-command VPS deploy script for Kotoba (Spring Boot + MySQL 8.4 + Caddy Auto-HTTPS)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${PROJECT_DIR}"

if [ ! -f ".env" ]; then
  echo "ERROR: Missing .env file. Run: cp .env.example .env && nano .env"
  exit 1
fi

set -a
source .env
set +a

if [ -z "${DOMAIN:-}" ] || [ "${DOMAIN}" = "kotoba.example.com" ]; then
  echo "ERROR: Please set a real DOMAIN in .env before deploying."
  exit 1
fi

if [ -z "${DB_PASSWORD:-}" ] || [ "${DB_PASSWORD}" = "replace-with-a-long-random-database-password" ]; then
  echo "ERROR: Please set a strong DB_PASSWORD in .env before deploying."
  exit 1
fi

PROFILE_ARGS=()
if [ -n "${RTC_TURN_CREDENTIAL:-}" ] && [ "${ENABLE_LOCAL_TURN:-false}" = "true" ]; then
  PROFILE_ARGS+=(--profile turn)
fi

echo "==> Building and starting MySQL 8.4, Kotoba Backend, and Caddy HTTPS..."
docker compose --env-file .env -f docker-compose.prod.yml "${PROFILE_ARGS[@]}" up -d --build --remove-orphans

echo "==> Waiting for backend health check (/api/health)..."
for i in $(seq 1 30); do
  if docker compose --env-file .env -f docker-compose.prod.yml exec -T app curl -fsS http://127.0.0.1:8080/api/health >/dev/null 2>&1; then
    echo "==> Kotoba is LIVE at https://${DOMAIN}"
    docker compose --env-file .env -f docker-compose.prod.yml ps
    exit 0
  fi
  sleep 3
done

echo "WARNING: Backend did not pass health check within 90s. Recent logs:"
docker compose --env-file .env -f docker-compose.prod.yml logs --tail=80 app
exit 1
