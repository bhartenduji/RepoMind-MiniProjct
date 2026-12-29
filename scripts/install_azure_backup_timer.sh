#!/usr/bin/env bash
# Install a root-owned snapshot script so a writable Git checkout is never run by the timer.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
    echo 'Run this installer with sudo.' >&2
    exit 1
fi

cd /home/azureuser/repomind
install -d -o root -g root -m 0755 /usr/local/libexec/repomind
install -o root -g root -m 0700 scripts/azure_sqlite_backup.sh \
    /usr/local/libexec/repomind/azure_sqlite_backup.sh
install -o root -g root -m 0700 scripts/azure_monitor.py \
    /usr/local/libexec/repomind/azure_monitor.py
install -o root -g root -m 0700 scripts/azure_blob_backup.py \
    /usr/local/libexec/repomind/azure_blob_backup.py
install -o root -g root -m 0644 scripts/systemd/repomind-sqlite-backup.service /etc/systemd/system/
install -o root -g root -m 0644 scripts/systemd/repomind-sqlite-backup.timer /etc/systemd/system/
install -o root -g root -m 0644 scripts/systemd/repomind-monitor.service /etc/systemd/system/
install -o root -g root -m 0644 scripts/systemd/repomind-monitor.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now repomind-sqlite-backup.timer
systemctl enable --now repomind-monitor.timer
systemctl reset-failed repomind-sqlite-backup.service || true
systemctl start repomind-sqlite-backup.service
test "$(systemctl show repomind-sqlite-backup.service -p Result --value)" = success
systemctl is-active repomind-sqlite-backup.timer
systemctl is-active repomind-monitor.timer
echo 'Verified daily SQLite backup timer is active.'
