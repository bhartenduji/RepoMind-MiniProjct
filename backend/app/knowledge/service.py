import asyncio
from time import monotonic
from typing import Optional, Any
from pathlib import Path

from app.core.config import Settings, get_settings
from app.core.logging import get_logger
from app.knowledge.graph.interface import GraphStore
from app.knowledge.graph.factory import TemporaryGraphStore, connect_neo4j, create_graph_store
from app.knowledge.graph.builder import GraphBuilder
from app.knowledge.vector.faiss_store import FAISSVectorStore
from app.knowledge.vector.embeddings import EmbeddingService
from app.knowledge.retrieval.hybrid import HybridRetriever, RetrievalResult

logger = get_logger("knowledge.service")


class KnowledgeService:
    """Singleton service managing the Knowledge Layer: Graph, Vector, and Hybrid Retrieval."""

    def __init__(self, settings: Optional[Settings] = None):
        self.settings = settings or get_settings()
        self._graph_store: Optional[GraphStore] = None
        self._vector_store: Optional[FAISSVectorStore] = None
        self._embedding_service: Optional[EmbeddingService] = None
        self._graph_builder: Optional[GraphBuilder] = None
        self._retriever: Optional[HybridRetriever] = None
        self._initialized = False
        self._init_lock = asyncio.Lock()
        self._graph_lock = asyncio.Lock()
        self._next_graph_retry = 0.0

    async def initialize(self) -> None:
        """Lazily initialize graph store, vector store, embeddings, and retriever."""
        if self._initialized:
            return

        async with self._init_lock:
            if self._initialized:
                return

            logger.info("Initializing KnowledgeService...")

            # 1. Embedding Service
            self._embedding_service = await asyncio.to_thread(
                EmbeddingService,
                model_name=self.settings.embedding_model,
                dimension=384,
            )

            # 2. Vector Store
            vector_path = self.settings.artifacts_dir / "faiss_index"
            self._vector_store = FAISSVectorStore(
                index_path=vector_path,
                dimension=self._embedding_service.get_dimension(),
            )
            try:
                await self._vector_store.load()
            except Exception as e:
                logger.warning(f"Could not load previous vector store snapshot: {e}")

            # 3. Graph Store
            await self.get_graph_store()

            # 4. Graph Builder
            self._graph_builder = GraphBuilder(self._graph_store)

            # 5. Hybrid Retriever
            self._retriever = HybridRetriever(
                graph_store=self._graph_store,
                vector_store=self._vector_store,
                embedding_service=self._embedding_service,
            )

            self._initialized = True
            logger.info("KnowledgeService initialized successfully")

    async def _resolve_graph_store_locked(self) -> GraphStore:
        if self._graph_store is None:
            self._graph_store = await create_graph_store(self.settings)
            self._next_graph_retry = monotonic() + 10
        elif (isinstance(self._graph_store, TemporaryGraphStore)
              and monotonic() >= self._next_graph_retry):
            self._next_graph_retry = monotonic() + 10
            try:
                primary = await connect_neo4j(self.settings)
            except Exception as exc:
                logger.warning("Neo4j reconnect failed: %s", exc)
            else:
                try:
                    await self._graph_store.reconnect(primary)
                except Exception:
                    await primary.close()
                    raise
                self._graph_store = primary
                if self._graph_builder:
                    self._graph_builder = GraphBuilder(primary)
                if self._retriever:
                    self._retriever = HybridRetriever(primary, self._vector_store, self._embedding_service)
                logger.info("Recovered Neo4j connection")
        return self._graph_store

    async def get_graph_store(self) -> GraphStore:
        async with self._graph_lock:
            return await self._resolve_graph_store_locked()

    async def get_vector_store(self) -> FAISSVectorStore:
        if not self._initialized or self._vector_store is None:
            await self.initialize()
        return self._vector_store  # type: ignore

    async def get_embedding_service(self) -> EmbeddingService:
        if not self._initialized or self._embedding_service is None:
            await self.initialize()
        return self._embedding_service  # type: ignore

    async def get_graph_builder(self) -> GraphBuilder:
        if not self._initialized or self._graph_builder is None:
            await self.initialize()
        else:
            await self.get_graph_store()
        return self._graph_builder  # type: ignore

    async def get_retriever(self) -> HybridRetriever:
        if not self._initialized or self._retriever is None:
            await self.initialize()
        else:
            await self.get_graph_store()
        return self._retriever  # type: ignore

    async def query(
        self, query: str, repository_id: str, mode: str = "hybrid", top_k: int = 10
    ) -> RetrievalResult:
        retriever = await self.get_retriever()
        return await retriever.retrieve(query, repository_id, mode=mode, top_k=top_k)

    async def get_status(self) -> dict[str, Any]:
        """Returns the health and operational status of all knowledge layer backends."""
        if not self._initialized:
            await self.initialize()

        graph_store = await self.get_graph_store()
        graph_stats = await graph_store.get_statistics()
        vector_stats = self._vector_store.get_statistics() if self._vector_store else {}
        emb_service = self._embedding_service

        return {
            "status": "ready" if self._initialized else "uninitialized",
            "graph": {
                "backend": graph_stats.get("backend", "unknown"),
                "total_nodes": graph_stats.get("total_nodes", 0),
                "total_edges": graph_stats.get("total_edges", 0),
                "nodes_by_label": graph_stats.get("nodes_by_label", {}),
                "edges_by_relationship": graph_stats.get("edges_by_relationship", {}),
            },
            "vector": {
                "backend": vector_stats.get("backend", "unknown"),
                "total_records": vector_stats.get("total_records", 0),
                "dimension": vector_stats.get("dimension", 384),
                "repositories_count": vector_stats.get("repositories_count", 0),
                "content_types": vector_stats.get("content_types", {}),
            },
            "embeddings": {
                "model": emb_service.get_model_name() if emb_service else "unknown",
                "dimension": emb_service.get_dimension() if emb_service else 384,
                "is_fallback": emb_service.is_fallback() if emb_service else True,
            },
        }

    async def close(self) -> None:
        """Persist data and close connections."""
        async with self._init_lock, self._graph_lock:
            if self._vector_store:
                try:
                    await self._vector_store.save()
                except Exception as e:
                    logger.warning(f"Error saving vector store: {e}")

            if self._graph_store:
                try:
                    if hasattr(self._graph_store, "save_snapshot"):
                        await self._graph_store.save_snapshot()
                    await self._graph_store.close()
                except Exception as e:
                    logger.warning(f"Error closing graph store: {e}")
                self._graph_store = None

            self._initialized = False
            logger.info("KnowledgeService shut down")


_global_knowledge_service: Optional[KnowledgeService] = None


def get_knowledge_service(settings: Optional[Settings] = None) -> KnowledgeService:
    global _global_knowledge_service
    if _global_knowledge_service is None:
        _global_knowledge_service = KnowledgeService(settings)
    return _global_knowledge_service
