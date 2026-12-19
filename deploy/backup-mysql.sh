#!/usr/bin/env bash
set -euo pipefail

# Automated compressed MySQL backup script (keeps last 14 daily backups)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${PROJECT_DIR}"

if [ ! -f ".env" ]; then
  echo "ERROR: Missing .env file in ${PROJECT_DIR}"
  exit 1
fi

set -a
source .env
set +a

BACKUP_DIR="${PROJECT_DIR}/deploy/backups"
mkdir -p "${BACKUP_DIR}"
STAMP="$(date +%Y%m%d_%H%M%S)"
DB_NAME="${DB_NAME:-itjp_interview}"
ROOT_PW="${DB_ROOT_PASSWORD:-${DB_PASSWORD}}"
OUT_FILE="${BACKUP_DIR}/${DB_NAME}_${STAMP}.sql.gz"

echo "==> Backing up MySQL database '${DB_NAME}' to ${OUT_FILE}..."
docker compose --env-file .env -f docker-compose.prod.yml exec -T mysql \
  mysqldump -uroot -p"${ROOT_PW}" --single-transaction --routines --triggers "${DB_NAME}" \
  | gzip -9 > "${OUT_FILE}"

# Prune backups older than 14 days
find "${BACKUP_DIR}" -name "${DB_NAME}_*.sql.gz" -type f -mtime +14 -delete
echo "==> Backup completed: $(du -h "${OUT_FILE}" | cut -f1)"
