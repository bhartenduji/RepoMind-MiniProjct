import asyncio
import hashlib
import json
import os
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional
import numpy as np
from pydantic import TypeAdapter, ValidationError

from app.core.logging import get_logger

logger = get_logger("knowledge.vector.faiss")

try:
    import msgspec
except ImportError:
    msgspec = None

# Try importing FAISS
HAVE_FAISS = False
try:
    import faiss
    HAVE_FAISS = True
except ImportError:
    faiss = None
    logger.warning("faiss-cpu not found; falling back to NumPy matrix vector search")


@dataclass
class VectorRecord:
    id: str  # unique ID
    repository_id: str
    content: str  # text that was embedded
    content_type: str  # "source_code", "function_summary", "documentation", "patch", "docstring"
    metadata: dict[str, Any] = field(default_factory=dict)
    embedding: list[float] | None = None


@dataclass
class SearchResult:
    record: VectorRecord
    score: float
    retrieval_method: str = "vector"


def _decode_metadata(raw: bytes) -> dict[str, Any]:
    try:
        return TypeAdapter(Any).validate_json(raw)
    except ValidationError:
        # Keep compatibility with snapshots accepted by the original JSON reader.
        return json.loads(raw)


def _atomic_write(path: Path, parts: tuple[bytes, ...]) -> None:
    stream = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    temporary = Path(stream.name)
    try:
        with stream:
            stream.writelines(parts)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def _write_cache(path: Path, source_digest: bytes, data: dict[str, Any]) -> None:
    try:
        packed = msgspec.msgpack.encode(data)
        _atomic_write(path, (source_digest, hashlib.sha256(packed).digest(), packed))
    except (OSError, OverflowError, TypeError, ValueError) as exc:
        logger.debug("Could not cache vector metadata: %s", exc)


def _read_metadata(path: Path) -> dict[str, Any]:
    raw = path.read_bytes()
    if msgspec is None:
        return _decode_metadata(raw)
    cache = path.with_suffix(".v1.msgpack")
    source_digest = hashlib.sha256(raw).digest()
    try:
        with cache.open("rb") as stream:
            if stream.read(32) == source_digest:
                checksum = stream.read(32)
                packed = stream.read()
                if hashlib.sha256(packed).digest() == checksum:
                    return msgspec.msgpack.decode(packed)
    except (OSError, msgspec.DecodeError):
        pass
    data = _decode_metadata(raw)
    _write_cache(cache, source_digest, data)
    return data


def _save_metadata(path: Path, data: dict[str, Any]) -> None:
    raw = json.dumps(data, separators=(",", ":"), default=str).encode("utf-8")
    _atomic_write(path, (raw,))
    if msgspec is not None:
        # Use the canonical JSON representation, including its conversion of custom values.
        _write_cache(path.with_suffix(".v1.msgpack"), hashlib.sha256(raw).digest(), _decode_metadata(raw))


class FAISSVectorStore:
    """FAISS-backed vector database with metadata filtering and disk persistence."""

    def __init__(self, index_path: str | Path, dimension: int = 384):
        self.index_path = Path(index_path)
        self.dimension = dimension
        self._lock = asyncio.Lock()

        # In-memory storage: id -> VectorRecord
        self.records: dict[str, VectorRecord] = {}
        self.id_list: list[str] = []

        # FAISS index (or None if using NumPy fallback)
        self._index: Optional[Any] = None
        self._init_index()

    def _init_index(self) -> None:
        if HAVE_FAISS and faiss is not None:
            # IndexFlatIP measures Inner Product (equivalent to Cosine Similarity when L2 normalized)
            self._index = faiss.IndexFlatIP(self.dimension)
        else:
            self._index = None

    def _normalize(self, v: np.ndarray) -> np.ndarray:
        norms = np.linalg.norm(v, axis=-1, keepdims=True)
        norms[norms == 0] = 1.0
        return v / norms

    async def add_records(self, records: list[VectorRecord]) -> None:
        if not records:
            return

        async with self._lock:
            # Filter out records without embeddings
            valid_records = [r for r in records if r.embedding is not None and len(r.embedding) == self.dimension]
            if not valid_records:
                logger.warning("No valid records with matching embedding dimension to add")
                return

            new_vectors = []
            for r in valid_records:
                # If record already exists, replace it
                if r.id in self.records:
                    self.records[r.id] = r
                else:
                    self.records[r.id] = r
                    self.id_list.append(r.id)
                new_vectors.append(r.embedding)

            # Rebuild index or add to existing
            if HAVE_FAISS and self._index is not None:
                # If we updated existing records, rebuild index to ensure exact alignment
                matrix = np.array([self.records[rid].embedding for rid in self.id_list], dtype=np.float32)
                matrix = self._normalize(matrix)
                self._index = faiss.IndexFlatIP(self.dimension)
                self._index.add(matrix)
            logger.info(f"Vector store now contains {len(self.records)} records")

    async def search(
        self,
        query_embedding: list[float],
        top_k: int = 10,
        filters: Optional[dict[str, Any]] = None,
    ) -> list[SearchResult]:
        if not query_embedding or len(query_embedding) != self.dimension:
            logger.warning(f"Query embedding dimension mismatch: got {len(query_embedding)}, expected {self.dimension}")
            return []

        async with self._lock:
            if not self.records or not self.id_list:
                return []

            q_vec = np.array([query_embedding], dtype=np.float32)
            q_vec = self._normalize(q_vec)

            if filters:
                candidates = [
                    record for record in self.records.values()
                    if all(
                        (record.repository_id if key == "repository_id"
                         else record.content_type if key == "content_type"
                         else record.metadata.get(key)) == value
                        for key, value in filters.items()
                    )
                ]
                if not candidates:
                    return []
                matrix = self._normalize(np.asarray([record.embedding for record in candidates], dtype=np.float32))
                similarities = matrix @ q_vec[0]
                ranked = np.argsort(-similarities, kind="stable")[:top_k]
                return [SearchResult(record=candidates[i], score=float(similarities[i])) for i in ranked]

            # How many candidates to pull before filtering
            total_records = len(self.id_list)
            fetch_k = min(total_records, max(top_k * 5, 50))

            scores: list[float] = []
            indices: list[int] = []

            if HAVE_FAISS and self._index is not None and self._index.ntotal > 0:
                dists, idxs = self._index.search(q_vec, fetch_k)
                scores = dists[0].tolist()
                indices = idxs[0].tolist()
            else:
                # NumPy fallback
                matrix = np.array([self.records[rid].embedding for rid in self.id_list], dtype=np.float32)
                matrix = self._normalize(matrix)
                sims = np.dot(matrix, q_vec[0])
                top_indices = np.argsort(sims)[::-1][:fetch_k]
                indices = top_indices.tolist()
                scores = [float(sims[i]) for i in indices]

            # Apply filters and construct SearchResult
            results: list[SearchResult] = []
            for idx, score in zip(indices, scores):
                if idx < 0 or idx >= len(self.id_list):
                    continue
                rec_id = self.id_list[idx]
                record = self.records.get(rec_id)
                if not record:
                    continue

                results.append(
                    SearchResult(
                        record=record,
                        score=float(score),
                        retrieval_method="vector",
                    )
                )

                if len(results) >= top_k:
                    break

            return results

    async def delete_by_repository(self, repository_id: str) -> int:
        async with self._lock:
            to_delete = [
                rid for rid, r in self.records.items() if r.repository_id == repository_id
            ]
            if not to_delete:
                return 0

            for rid in to_delete:
                del self.records[rid]
            self.id_list = [rid for rid in self.id_list if rid not in set(to_delete)]

            # Rebuild index
            if HAVE_FAISS and self._index is not None:
                self._index = faiss.IndexFlatIP(self.dimension)
                if self.id_list:
                    matrix = np.array([self.records[rid].embedding for rid in self.id_list], dtype=np.float32)
                    matrix = self._normalize(matrix)
                    self._index.add(matrix)

            logger.info(f"Deleted {len(to_delete)} vector records for repository {repository_id}")
            return len(to_delete)

    async def save(self) -> None:
        async with self._lock:
            # Handle index_path as either directory or file prefix
            if self.index_path.suffix:
                dir_path = self.index_path.parent
                faiss_file = self.index_path
                meta_file = dir_path / f"{self.index_path.stem}_meta.json"
            else:
                dir_path = self.index_path
                faiss_file = dir_path / "index.faiss"
                meta_file = dir_path / "metadata.json"

            dir_path.mkdir(parents=True, exist_ok=True)

            # 1. Save FAISS index
            if HAVE_FAISS and self._index is not None:
                faiss.write_index(self._index, str(faiss_file))

            # 2. Save metadata + embeddings
            records_data = []
            for rid in self.id_list:
                r = self.records[rid]
                records_data.append(
                    {
                        "id": r.id,
                        "repository_id": r.repository_id,
                        "content": r.content,
                        "content_type": r.content_type,
                        "metadata": r.metadata,
                        "embedding": r.embedding,
                    }
                )

            _save_metadata(meta_file, {"dimension": self.dimension, "id_list": self.id_list, "records": records_data})
            logger.info(f"Saved FAISS index and metadata ({len(self.records)} records) to {dir_path}")

    async def load(self) -> None:
        async with self._lock:
            if self.index_path.suffix:
                dir_path = self.index_path.parent
                faiss_file = self.index_path
                meta_file = dir_path / f"{self.index_path.stem}_meta.json"
            else:
                dir_path = self.index_path
                faiss_file = dir_path / "index.faiss"
                meta_file = dir_path / "metadata.json"

            if not meta_file.exists():
                logger.debug(f"Metadata file {meta_file} does not exist; skipping load")
                return

            data = await asyncio.to_thread(_read_metadata, meta_file)

            self.dimension = data.get("dimension", self.dimension)
            self.id_list = data.get("id_list", [])
            self.records = {}

            for item in data.get("records", []):
                rec = VectorRecord(
                    id=item["id"],
                    repository_id=item["repository_id"],
                    content=item["content"],
                    content_type=item["content_type"],
                    metadata=item.get("metadata", {}),
                    embedding=item.get("embedding"),
                )
                self.records[rec.id] = rec

            if HAVE_FAISS and faiss_file.exists():
                try:
                    self._index = faiss.read_index(str(faiss_file))
                except Exception as e:
                    logger.warning(f"Failed to read FAISS index from {faiss_file}: {e}, rebuilding")
                    self._init_index()
                    if self.id_list:
                        matrix = np.array([self.records[rid].embedding for rid in self.id_list], dtype=np.float32)
                        matrix = self._normalize(matrix)
                        self._index.add(matrix)
            elif self.id_list:
                # Rebuild if no index file or using numpy
                if HAVE_FAISS:
                    self._init_index()
                    matrix = np.array([self.records[rid].embedding for rid in self.id_list], dtype=np.float32)
                    matrix = self._normalize(matrix)
                    self._index.add(matrix)

            logger.info(f"Loaded {len(self.records)} records into vector store from {dir_path}")

    def get_statistics(self) -> dict[str, Any]:
        content_types: dict[str, int] = {}
        repos: set[str] = set()
        for r in self.records.values():
            content_types[r.content_type] = content_types.get(r.content_type, 0) + 1
            repos.add(r.repository_id)

        return {
            "total_records": len(self.records),
            "dimension": self.dimension,
            "repositories_count": len(repos),
            "content_types": content_types,
            "backend": "faiss" if (HAVE_FAISS and self._index is not None) else "numpy",
            "index_path": str(self.index_path),
        }
