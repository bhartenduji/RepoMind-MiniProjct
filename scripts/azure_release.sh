#!/usr/bin/env bash
# Run on the existing RepoMind Azure VM after pulling GitHub main.
set -euo pipefail
cd /home/azureuser/repomind
test -f /etc/repomind/backend.env

# SQLite's online backup API copies a consistent snapshot while the service runs.
# The backup stays in the existing private data volume and contains no env file.
docker exec -i repomind-backend python - <<'PY'
import datetime
import pathlib
import sqlite3

source = pathlib.Path("/app/data/repomind.db")
if not source.is_file():
    raise SystemExit("Database file is missing; deployment stopped before changes.")
stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
destination = source.with_name(f"backup-before-release-{stamp}.db")
with sqlite3.connect(source) as current, sqlite3.connect(destination) as backup:
    current.backup(backup)
print(f"Database backup: {destination}")
PY

git -c safe.directory=/home/azureuser/repomind pull --ff-only origin main
revision=$(git -c safe.directory=/home/azureuser/repomind rev-parse --short HEAD)
compose=(docker compose --env-file /etc/repomind/backend.env -f docker-compose.yml -f compose.azure.yml --profile neo4j)
log_path=/tmp/repomind-release-build.log
if ! "${compose[@]}" up -d --no-deps --build backend frontend >"$log_path" 2>&1; then
    echo "Release build failed; last 30 log lines:"
    tail -n 30 "$log_path"
    exit 1
fi

for attempt in $(seq 1 45); do
    if health=$(curl --fail --silent --max-time 5 http://127.0.0.1:8000/api/v1/health); then
        if [[ "$health" != *'"status":"healthy"'* ]]; then
            echo "Backend answered, but health is not healthy: $health"
            exit 1
        fi
        docker exec repomind-backend python -c '
import json
import sys
services = json.loads(sys.argv[1])["services"]
bad = [name for name in ("database", "neo4j", "docker_sandbox", "faiss")
       if services.get(name) != "available"]
print("Core services available" if not bad else "Unavailable core services: " + ", ".join(bad))
sys.exit(bool(bad))
' "$health"
        if ! curl --fail --silent --max-time 5 --output /dev/null http://127.0.0.1:5173/; then
            echo "Backend is healthy, but the frontend did not answer locally."
            exit 1
        fi
        echo "Git revision: $revision"
        echo "Health: $health"
        "${compose[@]}" ps backend frontend
        docker exec -i repomind-backend python - <<'PY'
import sqlite3
connection = sqlite3.connect("/app/data/repomind.db")
encrypted, legacy = connection.execute("""
    SELECT
      SUM(CASE WHEN access_token LIKE 'rmenc:v1:%' THEN 1 ELSE 0 END),
      SUM(CASE WHEN access_token IS NOT NULL AND access_token != ''
               AND access_token NOT LIKE 'rmenc:v1:%' THEN 1 ELSE 0 END)
    FROM repositories
""").fetchone()
print(f"Repository tokens: {encrypted or 0} encrypted, {legacy or 0} legacy")
if legacy:
    raise SystemExit("Legacy repository tokens remain; check backend migration logs.")
PY
        exit 0
    fi
    sleep 2
done
echo "The containers were updated, but backend health did not recover within 90 seconds."
"${compose[@]}" ps backend frontend
exit 1
