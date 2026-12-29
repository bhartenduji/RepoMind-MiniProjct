# RepoMind operations and recovery runbook

This runbook is for the Azure VM deployment. It is deliberately explicit about the
SQLite database and Docker-managed volumes used by the current prototype. Compose
may prefix volume names with its project name, so resolve volumes from container
mount destinations instead of hard-coding names. It does not expose credentials.

## Automated SQLite snapshots

`scripts/azure_sqlite_backup.sh` makes a live, integrity-checked SQLite snapshot
in `/home/azureuser/repomind-backups/sqlite/<UTC timestamp>/`. It saves a SHA-256
manifest and retains 14 days of these local snapshots. The release script runs it
before rebuilding containers. To enable daily snapshots on the Azure VM, run once:

```bash
cd /home/azureuser/repomind
sudo bash scripts/install_azure_backup_timer.sh
sudo systemctl status repomind-sqlite-backup.service --no-pager
sudo systemctl list-timers repomind-sqlite-backup.timer --no-pager
sudo systemctl list-timers repomind-monitor.timer --no-pager
```

The installer also enables a five-minute local health monitor. It checks the
backend, frontend, database, Neo4j, Docker Sandbox, FAISS, and whether a verified
SQLite snapshot was made within 36 hours. Failures appear in
`journalctl -u repomind-monitor.service`. To receive change-only email alerts,
set `REPOMIND_ALERT_EMAIL` to the operations mailbox in the root-owned
`/etc/repomind/backend.env`; the existing SMTP settings are used to send them.
Without an alert destination, failures are logged but no email is sent. Re-run
`sudo bash scripts/install_azure_backup_timer.sh` after updating the scripts.

The timer uses a root-owned copy of the snapshot script. Docker and the local backup
directory are root-only on this VM; the Git checkout is not executed by the timer.
Reinstall after changing the snapshot script or service unit. The scheduled run is
02:00 UTC (07:30 India Standard Time). After every release,
confirm the timer and most recent backup. The snapshot covers the SQLite database
only. Without the cloud setting below, it stays on the same VM and is **not**
disaster recovery or an off-site copy.
Repository checkouts, artifacts, Neo4j, and the encryption key still need the
separate maintenance-window backup below. Copy encrypted backups to another
access-controlled location and perform a restore drill before production use.

## Off-VM SQLite copy

Create a dedicated private Azure Blob storage account with anonymous access and
account keys disabled. Give the VM's system-assigned managed identity **Storage
Blob Data Contributor** on that account or, preferably, just its `sqlite-snapshots`
container. Store only the account and container names in root-owned
`/etc/repomind/backup.env`:

```dotenv
REPOMIND_BACKUP_ACCOUNT=<storage-account-name>
REPOMIND_BACKUP_CONTAINER=sqlite-snapshots
```

The daily backup service uploads each verified SQLite snapshot using a short-lived
identity token. It then downloads the blob to a temporary file, checks its SHA-256
and SQLite integrity, and discards the temporary copy. Failed upload or restore
verification makes the service fail and appears in the system journal. Blob soft
delete protects against accidental deletion; define a lifecycle policy before
accumulated snapshots become costly. The off-VM copy does not include Neo4j,
repository checkouts, artifacts, or secrets.

## Backup (maintenance window)

Run in a root shell (`sudo -i`) from `/home/azureuser/repomind`. On the
current VM, `azureuser` cannot access the Docker socket or root-owned backups.

```bash
set -eu
stamp=$(date -u +%Y%m%dT%H%M%SZ)
dest="/home/azureuser/repomind-backups/$stamp"
mkdir -p "$dest"

# Stop writers before copying SQLite and the repository/artifact volumes.
docker compose --env-file /etc/repomind/backend.env -f docker-compose.yml \
  -f compose.azure.yml --profile neo4j stop backend

data_volume="$(docker inspect repomind-backend --format '{{range .Mounts}}{{if eq .Destination "/app/data"}}{{.Name}}{{end}}{{end}}')"
artifact_volume="$(docker inspect repomind-backend --format '{{range .Mounts}}{{if eq .Destination "/app/artifacts"}}{{.Name}}{{end}}{{end}}')"
neo4j_volume="$(docker inspect repomind-neo4j --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}')"
test -n "$data_volume" -a -n "$artifact_volume" -a -n "$neo4j_volume"
printf 'Resolved volumes: data=%s artifacts=%s neo4j=%s\n' "$data_volume" "$artifact_volume" "$neo4j_volume"

docker run --rm -v "$data_volume":/source:ro -v "$dest":/backup alpine \
  sh -c 'cp -p /source/repomind.db /backup/repomind.db'
docker run --rm -v "$neo4j_volume":/source:ro -v "$dest":/backup alpine \
  sh -c 'tar -czf /backup/neo4j-data.tgz -C /source .'
docker run --rm -v "$data_volume":/source:ro -v "$dest":/backup alpine \
  sh -c 'tar -czf /backup/repository-data.tgz -C /source .'
docker run --rm -v "$artifact_volume":/source:ro -v "$dest":/backup alpine \
  sh -c 'tar -czf /backup/artifacts.tgz -C /source .'
sha256sum "$dest"/* > "$dest/SHA256SUMS"

docker compose --env-file /etc/repomind/backend.env -f docker-compose.yml \
  -f compose.azure.yml --profile neo4j start backend
echo "Backup created at $dest"
```

Store the resulting directory in an encrypted, access-controlled backup store.
Do not copy `/etc/repomind/backend.env` into the backup; rotate secrets separately.

## Restore drill (disposable clone only)

Never restore over production without an approved maintenance window. On a disposable
VM, verify the archive before extracting:

```bash
sha256sum -c SHA256SUMS
mkdir -p /tmp/repomind-restore-check
tar -xzf neo4j-data.tgz -C /tmp/repomind-restore-check
tar -xzf repository-data.tgz -C /tmp/repomind-restore-check
tar -xzf artifacts.tgz -C /tmp/repomind-restore-check
test -s repomind.db
test -d /tmp/repomind-restore-check
```

Start the disposable stack with the restored volumes, then verify:

```bash
curl --fail http://127.0.0.1:8000/api/v1/health
docker compose ps
```

The expected health response has `database`, `neo4j`, `docker_sandbox`, and `faiss`
set to `available`. Confirm that the Atlas Notes demo remains read-only and that a
known private repository is visible only to its owner/team before declaring the
restore successful.

## Recovery and rollback

1. Stop public traffic at the reverse proxy and preserve logs.
2. Take a fresh backup of the failed state before restoring anything.
3. Restore the selected database and volume archives on the disposable clone first.
4. Re-deploy the exact Git commit recorded in the incident (`git rev-parse HEAD`).
5. Run the health check, authentication smoke test, demo read-only check, private
   repository permission check, and a sandbox verification test.
6. Promote the restored stack only after those checks pass; otherwise roll back to
   the previous image/volume pair.

Retention, off-site replication, restore frequency, and RPO/RTO targets must be set
by the organization before production customer data is accepted.
