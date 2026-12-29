"""Cloud uploads must refuse snapshots that cannot be restored."""
import importlib.util
from pathlib import Path
import sqlite3

import pytest


def test_snapshot_integrity_gate(tmp_path):
    script = Path(__file__).resolve().parents[2] / 'scripts' / 'azure_blob_backup.py'
    spec = importlib.util.spec_from_file_location('azure_blob_backup', script)
    backup = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(backup)

    database = tmp_path / 'repomind.db'
    with sqlite3.connect(database) as connection:
        connection.execute('CREATE TABLE users (id INTEGER PRIMARY KEY)')
        connection.execute('INSERT INTO users VALUES (1)')
    manifest = tmp_path / 'SHA256SUMS'
    manifest.write_text(f'{backup.sha256(database)}  repomind.db\n')
    assert backup.verified_files(tmp_path) == (database, manifest)

    with database.open('ab') as output:
        output.write(b'changed')
    with pytest.raises(RuntimeError, match='checksum'):
        backup.verified_files(tmp_path)
