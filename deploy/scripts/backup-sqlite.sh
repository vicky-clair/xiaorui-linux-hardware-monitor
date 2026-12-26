#!/usr/bin/env bash
set -euo pipefail

# Online SQLite backup using VACUUM INTO (safe with WAL mode; never raw-copies live DB).
# Usage:
#   ./deploy/scripts/backup-sqlite.sh [DB_PATH] [BACKUP_DIR] [RETENTION_COUNT]
# Or against running Docker Compose API container:
#   LHM_DOCKER_CONTAINER=lhm-api ./deploy/scripts/backup-sqlite.sh /data/lhm.sqlite ./backups 14

DB_PATH="${1:-./data/lhm.sqlite}"
BACKUP_DIR="${2:-./backups}"
RETENTION_COUNT="${3:-14}"
CONTAINER="${LHM_DOCKER_CONTAINER:-}"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="lhm-${TIMESTAMP}.sqlite"
mkdir -p "${BACKUP_DIR}"
ABS_BACKUP_DIR="$(cd "${BACKUP_DIR}" && pwd)"
HOST_OUT="${ABS_BACKUP_DIR}/${BACKUP_FILE}"

echo "[backup] Starting online SQLite backup (${TIMESTAMP})..."

CHECK_RES=""
CONTAINER_TMP=""
cleanup_tmp() {
  if [[ -n "${CONTAINER}" && -n "${CONTAINER_TMP}" ]]; then
    docker exec "${CONTAINER}" rm -f "${CONTAINER_TMP}" >/dev/null 2>&1 || true
  fi
}
trap cleanup_tmp EXIT

if [[ -n "${CONTAINER}" ]]; then
  # 写入与源库同持久化卷的临时文件，避免受限于 64 MiB /tmp tmpfs
  CONTAINER_TMP="$(dirname "${DB_PATH}")/.backup-${TIMESTAMP}.sqlite"
  CHECK_RES="$(docker exec "${CONTAINER}" bun -e "
    import { Database } from 'bun:sqlite';
    const db = new Database(process.argv[1], { readonly: true });
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('VACUUM INTO ' + JSON.stringify(process.argv[2]));
    db.close();
    const verify = new Database(process.argv[2], { readonly: true });
    const row = verify.query('PRAGMA integrity_check;').get();
    verify.close();
    console.log(row && row.integrity_check ? row.integrity_check : 'error');
  " "${DB_PATH}" "${CONTAINER_TMP}")"
  if [[ "${CHECK_RES}" != "ok" ]]; then
    echo "[backup] ERROR: In-container backup integrity check failed: ${CHECK_RES}" >&2
    exit 1
  fi
  docker cp "${CONTAINER}:${CONTAINER_TMP}" "${HOST_OUT}"
  docker exec "${CONTAINER}" rm -f "${CONTAINER_TMP}"
  CONTAINER_TMP=""
elif command -v sqlite3 >/dev/null 2>&1; then
  ESCAPED_OUT="${HOST_OUT//\'/\'\'}"
  sqlite3 "${DB_PATH}" ".timeout 5000" "VACUUM INTO '${ESCAPED_OUT}';"
elif command -v bun >/dev/null 2>&1; then
  bun -e "
    import { Database } from 'bun:sqlite';
    const db = new Database(process.argv[1], { readonly: true });
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('VACUUM INTO ' + JSON.stringify(process.argv[2]));
    db.close();
  " "${DB_PATH}" "${HOST_OUT}"
elif command -v python3 >/dev/null 2>&1; then
  python3 -c "
import sqlite3, sys
src = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True, timeout=5.0)
dst = sqlite3.connect(sys.argv[2])
src.backup(dst)
dst.close()
src.close()
" "${DB_PATH}" "${HOST_OUT}"
else
  echo "[backup] ERROR: Neither LHM_DOCKER_CONTAINER, sqlite3, bun, nor python3 available." >&2
  exit 1
fi

# Verify backup integrity immediately (fail-closed: never silently skip verification)
if [[ -z "${CHECK_RES}" ]]; then
  if command -v sqlite3 >/dev/null 2>&1; then
    CHECK_RES="$(sqlite3 "${HOST_OUT}" "PRAGMA integrity_check;")"
  elif command -v bun >/dev/null 2>&1; then
    CHECK_RES="$(bun -e "
      import { Database } from 'bun:sqlite';
      const db = new Database(process.argv[1], { readonly: true });
      const row = db.query('PRAGMA integrity_check;').get();
      db.close();
      console.log(row && row.integrity_check ? row.integrity_check : 'error');
    " "${HOST_OUT}")"
  elif command -v python3 >/dev/null 2>&1; then
    CHECK_RES="$(python3 -c "
import sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
res = conn.execute('PRAGMA integrity_check;').fetchone()[0]
conn.close()
print(res)
" "${HOST_OUT}")"
  else
    echo "[backup] ERROR: No sqlite3/bun/python3 available to verify backup integrity (fail-closed)." >&2
    rm -f "${HOST_OUT}"
    exit 1
  fi
fi

if [[ "${CHECK_RES}" != "ok" ]]; then
  echo "[backup] ERROR: Backup integrity check failed: ${CHECK_RES}" >&2
  rm -f "${HOST_OUT}"
  exit 1
fi

sha256sum "${HOST_OUT}" > "${HOST_OUT}.sha256"
echo "[backup] Created ${HOST_OUT} (integrity=${CHECK_RES})"

# Retention pruning (keep newest RETENTION_COUNT backups)
mapfile -t OLD_FILES < <(ls -1t "${ABS_BACKUP_DIR}"/lhm-*.sqlite 2>/dev/null | tail -n +"$((RETENTION_COUNT + 1))" || true)
for f in "${OLD_FILES[@]}"; do
  rm -f "${f}" "${f}.sha256"
  echo "[backup] Pruned old backup: $(basename "${f}")"
done
