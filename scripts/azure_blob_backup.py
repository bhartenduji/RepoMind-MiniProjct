#!/usr/bin/env python3
"""Copy a verified SQLite snapshot to a private Azure Blob container.

Uses the VM's system-assigned identity and container-scoped Blob Data Contributor.
No account key or SAS is stored on the VM.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import tempfile
from datetime import datetime, timezone
from email.utils import format_datetime
from urllib.parse import quote
from urllib.request import Request, build_opener, ProxyHandler, urlopen

VERSION = '2023-11-03'


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def verified_files(directory: Path) -> tuple[Path, Path]:
    database = directory / 'repomind.db'
    manifest = directory / 'SHA256SUMS'
    expected = manifest.read_text().split()[0]
    if len(expected) != 64 or sha256(database) != expected:
        raise RuntimeError('Snapshot checksum does not match its manifest.')
    with sqlite3.connect(f'file:{database}?mode=ro', uri=True) as check:
        if check.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise RuntimeError('Snapshot SQLite integrity check failed.')
    return database, manifest


def token() -> str:
    endpoint = ('http://169.254.169.254/metadata/identity/oauth2/token?'
                'api-version=2018-02-01&resource=https%3A%2F%2Fstorage.azure.com%2F')
    request = Request(endpoint, headers={'Metadata': 'true'})
    with build_opener(ProxyHandler({})).open(request, timeout=10) as response:
        return json.load(response)['access_token']


def storage_request(url: str, identity: str, method: str, data: bytes | None = None):
    headers = {
        'Authorization': f'Bearer {identity}',
        'x-ms-version': VERSION,
        'x-ms-date': format_datetime(datetime.now(timezone.utc), usegmt=True),
    }
    if data is not None:
        headers['Content-Type'] = 'application/octet-stream'
        if '?restype=container' not in url:
            headers['x-ms-blob-type'] = 'BlockBlob'
    request = Request(url, data=data, headers=headers, method=method)
    return urlopen(request, timeout=120)


def main() -> None:
    account = os.environ.get('REPOMIND_BACKUP_ACCOUNT', '')
    container = os.environ.get('REPOMIND_BACKUP_CONTAINER', 'sqlite-snapshots')
    if not re.fullmatch(r'[a-z0-9]{3,24}', account) or not re.fullmatch(r'[a-z0-9-]{3,63}', container):
        raise SystemExit('Set a valid REPOMIND_BACKUP_ACCOUNT and REPOMIND_BACKUP_CONTAINER.')
    directory = Path(sys.argv[1]).resolve()
    database, manifest = verified_files(directory)
    identity = token()
    root = f'https://{account}.blob.core.windows.net/{container}'
    for path in (database, manifest):
        blob = f'{root}/{quote(directory.name)}/{path.name}'
        with storage_request(blob, identity, 'PUT', path.read_bytes()) as response:
            if response.status != 201:
                raise RuntimeError(f'Blob upload returned HTTP {response.status}.')
    # Verify a real download, not only an upload response or metadata lookup.
    blob = f'{root}/{quote(directory.name)}/repomind.db'
    with tempfile.TemporaryDirectory(prefix='repomind-cloud-restore-') as scratch:
        restored = Path(scratch) / 'repomind.db'
        with storage_request(blob, identity, 'GET') as response, restored.open('wb') as output:
            for block in iter(lambda: response.read(1024 * 1024), b''):
                output.write(block)
        if sha256(restored) != sha256(database):
            raise RuntimeError('Downloaded cloud backup checksum differs from source.')
        with sqlite3.connect(restored) as check:
            if check.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise RuntimeError('Downloaded cloud backup failed SQLite integrity check.')
    (directory / 'CLOUD_VERIFIED').write_text(f'{account}/{container}/{directory.name}\n')
    print(f'Cloud backup uploaded and restored: {account}/{container}/{directory.name} (checksum and SQLite integrity verified).')


if __name__ == '__main__':
    main()
