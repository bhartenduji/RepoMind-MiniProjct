"""Exercise production monitor failure and recovery signals without contacting Azure."""
import importlib.util
import io
import json
from pathlib import Path
import time


def test_health_and_backup_monitor(tmp_path, monkeypatch):
    script = Path(__file__).resolve().parents[2] / 'scripts' / 'azure_monitor.py'
    spec = importlib.util.spec_from_file_location('azure_monitor', script)
    monitor = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(monitor)

    class Response(io.BytesIO):
        status = 200
        def __enter__(self):
            return self
        def __exit__(self, *_):
            self.close()

    def urlopen(url, timeout):
        if url.endswith('/health'):
            return Response(json.dumps({'status': 'healthy', 'services': {
                name: 'available' for name in ('database', 'neo4j', 'docker_sandbox', 'faiss')
            }}).encode())
        return Response(b'ok')

    monkeypatch.setattr(monitor, 'urlopen', urlopen)
    assert 'no verified SQLite backup' in monitor.check(tmp_path)[0]
    backup = tmp_path / '20261224T000000Z'
    backup.mkdir()
    (backup / 'repomind.db').write_bytes(b'snapshot')
    (backup / 'SHA256SUMS').write_text('verified')
    assert monitor.check(tmp_path, now=time.time()) == []
    monkeypatch.setenv('REPOMIND_BACKUP_ACCOUNT', 'repomindbackup')
    assert 'no cloud-restored SQLite backup' in monitor.check(tmp_path)[0]
    (backup / 'CLOUD_VERIFIED').write_text('repomindbackup/sqlite-snapshots/20261224T000000Z')
    assert monitor.check(tmp_path, now=time.time()) == []

    def broken(url, timeout):
        raise OSError('offline')
    monkeypatch.setattr(monitor, 'urlopen', broken)
    assert len(monitor.check(tmp_path)) == 2
