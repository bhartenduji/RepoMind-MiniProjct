#!/usr/bin/env bash
# Daily online SQLite snapshot for the existing Azure VM. This is not an off-site backup.
set -euo pipefail
umask 077

backup_root=/home/azureuser/repomind-backups/sqlite
mkdir -p "$backup_root"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
pending=$(mktemp -d "$backup_root/.pending-${stamp}-XXXXXX")
container_snapshot="/tmp/repomind-snapshot-${stamp}-$$.db"
cleanup() {
    docker exec repomind-backend rm -f "$container_snapshot" >/dev/null 2>&1 || true
    if [[ -d "$pending" ]]; then rm -rf -- "$pending"; fi
}
trap cleanup EXIT

docker exec -i repomind-backend python - "$container_snapshot" <<'PY'
import pathlib
import sqlite3
import sys

source = pathlib.Path('/app/data/repomind.db')
destination = pathlib.Path(sys.argv[1])
if not source.is_file():
    raise SystemExit('RepoMind database is missing; no backup was made.')
with sqlite3.connect(source) as current, sqlite3.connect(destination) as snapshot:
    current.backup(snapshot)
with sqlite3.connect(f'file:{destination}?mode=ro', uri=True) as check:
    if check.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
        raise SystemExit('SQLite integrity check failed; no backup was published.')
PY

docker cp "repomind-backend:$container_snapshot" "$pending/repomind.db"
python3 - "$pending/repomind.db" <<'PY'
import sqlite3
import sys

with sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True) as check:
    if check.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
        raise SystemExit('Copied SQLite snapshot failed integrity check.')
    # Restore into an isolated database and compare every application table.
    with sqlite3.connect(':memory:') as restored:
        check.backup(restored)
        if restored.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise SystemExit('Backup restoration verification failed.')
        for (table,) in check.execute("SELECT name FROM sqlite_master WHERE type='table'"):
            quoted = '"' + table.replace('"', '""') + '"'
            expected = check.execute(f'SELECT COUNT(*) FROM {quoted}').fetchone()[0]
            actual = restored.execute(f'SELECT COUNT(*) FROM {quoted}').fetchone()[0]
            if actual != expected:
                raise SystemExit('Restored table count does not match backup.')
print('Verified isolated SQLite restoration and table counts.')
PY
(
    cd "$pending"
    sha256sum repomind.db > SHA256SUMS
)
chmod 600 "$pending/repomind.db" "$pending/SHA256SUMS"
if [[ -e "$backup_root/$stamp" ]]; then
    echo "A backup with timestamp $stamp already exists; refusing to overwrite it." >&2
    exit 1
fi
mv -- "$pending" "$backup_root/$stamp"
pending=''

if [[ -n "${REPOMIND_BACKUP_ACCOUNT:-}" ]]; then
    python3 /usr/local/libexec/repomind/azure_blob_backup.py "$backup_root/$stamp"
fi

# Retain 14 daily snapshots on this VM. Replicate externally before relying on them.
find "$backup_root" -mindepth 1 -maxdepth 1 -type d \
    -name '20??????T??????Z' -mtime +13 -exec rm -rf -- {} +
echo "Verified SQLite backup: $backup_root/$stamp"
