import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.knowledge.vector import faiss_store as store


@unittest.skipIf(store.msgspec is None, "requires the Azure vector metadata cache")
class VectorMetadataCacheTests(unittest.TestCase):
    def test_legacy_snapshot_cache_hit_corruption_and_same_size_edit(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root, "metadata.json")
            source = {"dimension": 2, "records": [{"id": "α", "embedding": [0.1, -0.5]}]}
            path.write_text(json.dumps(source), encoding="utf-8")
            self.assertEqual(store._read_metadata(path), source)
            with patch.object(store, "_decode_metadata", side_effect=AssertionError("unexpected JSON parse")):
                self.assertEqual(store._read_metadata(path), source)
            cache = path.with_suffix(".v1.msgpack")
            cache.write_bytes(cache.read_bytes()[:-1])
            self.assertEqual(store._read_metadata(path), source)
            source["records"][0]["embedding"][0] = 0.9
            path.write_text(json.dumps(source), encoding="utf-8")
            self.assertEqual(store._read_metadata(path), source)

    def test_save_can_be_read_by_both_cache_and_json_readers(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root, "sample_meta.json")
            data = {"records": [{"path": Path("source.py"), "embedding": [1.2345678901234567]}]}
            store._save_metadata(path, data)
            expected = json.loads(path.read_bytes())
            with patch.object(store, "_decode_metadata", side_effect=AssertionError("cache was not populated")):
                self.assertEqual(store._read_metadata(path), expected)
            with patch.object(store, "msgspec", None):
                self.assertEqual(store._read_metadata(path), expected)
