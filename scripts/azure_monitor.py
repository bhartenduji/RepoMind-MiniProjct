#!/usr/bin/env python3
"""Check local production health and the latest verified backup."""
import json
import os
from pathlib import Path
import smtplib
import ssl
import sys
import time
from email.message import EmailMessage
from urllib.request import urlopen


def check(backup_root: Path, now: float | None = None) -> list[str]:
    now = time.time() if now is None else now
    problems = []
    try:
        with urlopen('http://127.0.0.1:8000/api/v1/health', timeout=8) as response:
            health = json.load(response)
        if health.get('status') != 'healthy':
            problems.append('backend health is degraded')
        for service in ('database', 'neo4j', 'docker_sandbox', 'faiss'):
            if health.get('services', {}).get(service) != 'available':
                problems.append(f'{service} is unavailable')
    except (OSError, ValueError, KeyError) as exc:
        problems.append(f'backend health request failed: {type(exc).__name__}')
    try:
        with urlopen('http://127.0.0.1:5173/', timeout=8) as response:
            if response.status != 200:
                problems.append(f'frontend returned HTTP {response.status}')
    except OSError as exc:
        problems.append(f'frontend request failed: {type(exc).__name__}')
    snapshots = [p for p in backup_root.glob('20??????T??????Z')
                 if p.is_dir() and (p / 'repomind.db').is_file() and (p / 'SHA256SUMS').is_file()]
    if not snapshots or now - max(p.stat().st_mtime for p in snapshots) > 36 * 3600:
        problems.append('no verified SQLite backup in the last 36 hours')
    cloud_markers = [(p / 'CLOUD_VERIFIED').stat().st_mtime
                     for p in snapshots if (p / 'CLOUD_VERIFIED').is_file()]
    if os.getenv('REPOMIND_BACKUP_ACCOUNT') and (
        not cloud_markers or now - max(cloud_markers) > 36 * 3600
    ):
        problems.append('no cloud-restored SQLite backup in the last 36 hours')
    return problems


def alert(problems: list[str]) -> None:
    recipient = os.getenv('REPOMIND_ALERT_EMAIL')
    if not recipient or not os.getenv('SMTP_HOST') or not os.getenv('SMTP_FROM'):
        return
    message = EmailMessage()
    message['From'] = os.environ['SMTP_FROM']
    message['To'] = recipient
    message['Subject'] = 'RepoMind production health alert' if problems else 'RepoMind health restored'
    message.set_content('\n'.join(problems) if problems else 'All monitored services and backups are healthy.')
    with smtplib.SMTP(os.environ['SMTP_HOST'], int(os.getenv('SMTP_PORT', '587')), timeout=15) as server:
        server.starttls(context=ssl.create_default_context())
        if os.getenv('SMTP_USER') and os.getenv('SMTP_PASSWORD'):
            server.login(os.environ['SMTP_USER'], os.environ['SMTP_PASSWORD'])
        server.send_message(message)


def main() -> int:
    problems = check(Path('/home/azureuser/repomind-backups/sqlite'))
    state = Path('/var/lib/repomind/monitor-state.json')
    state.parent.mkdir(parents=True, exist_ok=True)
    previous = json.loads(state.read_text()) if state.exists() else []
    if problems != previous:
        alert(problems)
        state.write_text(json.dumps(problems))
    print('RepoMind healthy' if not problems else '; '.join(problems))
    return bool(problems)


if __name__ == '__main__':
    sys.exit(main())
