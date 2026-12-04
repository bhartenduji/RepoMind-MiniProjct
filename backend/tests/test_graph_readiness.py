import asyncio
import threading
import unittest
from unittest.mock import AsyncMock, Mock, patch

from app.api.v1 import health
from app.core.config import Settings
from app.knowledge import service as knowledge
from app.knowledge.graph.neo4j_store import Neo4jGraphStore
from app.schemas.common import ServiceStatus


class GraphReadinessTests(unittest.IsolatedAsyncioTestCase):
    async def test_neo4j_probe_completes_while_embeddings_are_loading(self):
        settings = Settings(neo4j_uri="bolt://localhost:7687")
        service = knowledge.KnowledgeService(settings)
        graph = Mock(spec=Neo4jGraphStore)
        graph.check_connectivity = AsyncMock()
        release = threading.Event()
        started = asyncio.Event()
        loop = asyncio.get_running_loop()

        def load_embeddings(**kwargs):
            loop.call_soon_threadsafe(started.set)
            if not release.wait(10):
                raise RuntimeError("Test did not release embedding initialization")
            return Mock(get_dimension=lambda: 384)

        with (
            patch.object(knowledge, "EmbeddingService", side_effect=load_embeddings),
            patch.object(knowledge, "FAISSVectorStore", return_value=Mock(load=AsyncMock())),
            patch.object(knowledge, "create_graph_store", new=AsyncMock(return_value=graph)) as connect,
            patch.object(health, "get_knowledge_service", return_value=service),
        ):
            initialization = asyncio.create_task(service.initialize())
            try:
                await asyncio.wait_for(started.wait(), timeout=3)
                status = await asyncio.wait_for(health.check_neo4j(settings), timeout=1)
                self.assertEqual(status, ServiceStatus.AVAILABLE)
                graph.check_connectivity.assert_awaited_once()
                self.assertFalse(initialization.done())
            finally:
                release.set()
                await initialization
            connect.assert_awaited_once()
