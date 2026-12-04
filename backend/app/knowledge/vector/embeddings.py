import asyncio
import hashlib
import json
import math
import os
import re
from pathlib import Path
from typing import Optional

from app.core.logging import get_logger

logger = get_logger("knowledge.vector.embeddings")


class EmbeddingService:
    """Generates dense vector embeddings using SentenceTransformers or a deterministic fallback."""

    def __init__(self, model_name: str = "all-MiniLM-L6-v2", dimension: int = 384):
        self.model_name = model_name
        self.dimension = dimension
        self._is_fallback = False
        self._model = None
        self._init_model()

    def _load_cached_minilm(self, sentence_transformer_cls):
        if self.model_name.rsplit("/", 1)[-1].casefold() != "all-minilm-l6-v2":
            return None

        hf_home = Path(os.environ.get("HF_HOME") or (Path.home() / ".cache" / "huggingface"))
        cache_root = Path(
            os.environ.get("HF_HUB_CACHE")
            or os.environ.get("HUGGINGFACE_HUB_CACHE")
            or (hf_home / "hub")
        )
        repository = cache_root / "models--sentence-transformers--all-MiniLM-L6-v2"
        ref = repository / "refs" / "main"
        if not ref.is_file():
            return None

        revision = ref.read_text(encoding="utf-8").strip()
        snapshot = repository / "snapshots" / revision
        manifest_path = snapshot / "modules.json"
        if not manifest_path.is_file():
            return None
        modules = json.loads(manifest_path.read_text(encoding="utf-8"))

        normalize = next(
            (item for item in modules if item.get("type", "").endswith(".Normalize")),
            None,
        )
        if normalize is None:
            return sentence_transformer_cls(str(snapshot))

        normalize_config = snapshot / normalize.get("path", "") / "config.json"
        if normalize_config.is_file():
            return sentence_transformer_cls(str(snapshot))

        transformer = next(
            (item for item in modules if item.get("type", "").endswith(".Transformer")),
            None,
        )
        pooling = next(
            (item for item in modules if item.get("type", "").endswith(".Pooling")),
            None,
        )
        if transformer is None or pooling is None:
            return None

        try:
            from sentence_transformers.sentence_transformer.modules import Pooling, Transformer
        except ImportError:
            from sentence_transformers.models import Pooling, Transformer

        transformer_path = snapshot / transformer.get("path", "")
        pooling_path = snapshot / pooling.get("path", "")
        if not transformer_path.is_dir() or not (pooling_path / "config.json").is_file():
            return None

        logger.info(
            "Using cached all-MiniLM-L6-v2 Transformer and Pooling modules; "
            "encode() applies the configured L2 normalization."
        )
        return sentence_transformer_cls(
            modules=[
                Transformer(str(transformer_path)),
                Pooling.load(str(pooling_path)),
            ]
        )

    def _init_model(self) -> None:
        try:
            from sentence_transformers import SentenceTransformer

            # Prefer the local HF snapshot when available so startup does not need a network request.
            self._model = self._load_cached_minilm(SentenceTransformer)
            if self._model is None:
                self._model = SentenceTransformer(self.model_name)
            self._is_fallback = False
            logger.info(f"Loaded sentence-transformers model: {self.model_name} (dim={self.dimension})")
        except Exception as e:
            self._model = None
            self._is_fallback = True
            logger.warning(
                f"SentenceTransformers model '{self.model_name}' could not be loaded ({e}). "
                "Using deterministic Hash/TF-IDF vector embeddings (development/offline fallback)."
            )

    def is_fallback(self) -> bool:
        return self._is_fallback

    def get_dimension(self) -> int:
        return self.dimension

    def get_model_name(self) -> str:
        return f"{self.model_name} (fallback: deterministic-hash)" if self._is_fallback else self.model_name

    def _fallback_embed(self, text: str) -> list[float]:
        """Deterministic feature hashing into unit-normalized vector."""
        if not text or not text.strip():
            # Return zero vector with small epsilon
            return [0.0] * self.dimension

        vec = [0.0] * self.dimension
        words = re.findall(r"\w+", text.lower())
        if not words:
            return [0.0] * self.dimension

        for word in words:
            # Deterministic hash to an index in 0..dimension-1 and a sign
            h = int(hashlib.md5(word.encode("utf-8")).hexdigest(), 16)
            idx = h % self.dimension
            sign = 1.0 if ((h >> 8) & 1) else -1.0
            vec[idx] += sign

        # Add 3-character n-grams for subword matching
        for word in words:
            if len(word) >= 3:
                for i in range(len(word) - 2):
                    ngram = word[i : i + 3]
                    h = int(hashlib.sha256(ngram.encode("utf-8")).hexdigest(), 16)
                    idx = h % self.dimension
                    sign = 1.0 if ((h >> 8) & 1) else -1.0
                    vec[idx] += 0.5 * sign

        # L2 normalize
        norm = math.sqrt(sum(x * x for x in vec))
        if norm > 0:
            vec = [x / norm for x in vec]
        return vec

    async def embed_text(self, text: str) -> list[float]:
        """Embed a single text string."""
        return (await self.embed_batch([text]))[0]

    async def embed_batch(self, texts: list[str]) -> list[list[float]]:
        """Embed a batch of text strings asynchronously."""
        if not texts:
            return []

        def _do_embed() -> list[list[float]]:
            if not self._is_fallback and self._model is not None:
                try:
                    embeddings = self._model.encode(
                        texts,
                        convert_to_numpy=True,
                        normalize_embeddings=True,
                        show_progress_bar=False,
                    )
                    return [emb.tolist() for emb in embeddings]
                except Exception as e:
                    logger.warning(f"SentenceTransformer encoding failed ({e}), falling back to hash embedding")

            # Fallback
            return [self._fallback_embed(t) for t in texts]

        return await asyncio.to_thread(_do_embed)
