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
    async def test_health_dependency_checks_overlap(self):
        from unittest.mock import patch
        from httpx import AsyncClient, ASGITransport
        from app.main import create_app
        from app.db.engine import get_session

        active = 0
        peak = 0

        async def delayed(*args):
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            await asyncio.sleep(0.01)
            active -= 1
            return ServiceStatus.AVAILABLE

        async def session_override():
            yield object()

        app = create_app()
        app.dependency_overrides[get_session] = session_override
        with (
            patch.object(health, "_service_status_cache", None),
            patch.object(health, "_service_status_cache_key", None),
            patch.object(health, "_service_status_checked_at", 0.0),
            patch.object(health, "check_database", new=delayed),
            patch.object(health, "check_neo4j", new=delayed),
            patch.object(health, "check_sandbox", new=delayed),
            patch.object(health, "check_faiss", new=delayed),
        ):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                response = await client.get("/api/v1/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(peak, 4)

    async def test_concurrent_readiness_requests_share_expensive_service_probes(self):
        calls = {"neo4j": 0, "sandbox": 0, "faiss": 0}

        async def probe(name):
            calls[name] += 1
            await asyncio.sleep(0.02)
            return ServiceStatus.AVAILABLE

        async def check_neo4j(_):
            return await probe("neo4j")

        async def check_sandbox(_):
            return await probe("sandbox")

        async def check_faiss():
            return await probe("faiss")

        settings = Settings(neo4j_uri="bolt://localhost:7687", docker_sandbox_enabled=True)
        with (
            patch.object(health, "_service_status_cache", None),
            patch.object(health, "_service_status_cache_key", None),
            patch.object(health, "_service_status_checked_at", 0.0),
            patch.object(health, "check_neo4j", new=check_neo4j),
            patch.object(health, "check_sandbox", new=check_sandbox),
            patch.object(health, "check_faiss", new=check_faiss),
        ):
            snapshots = await asyncio.gather(*[
                health.service_status_snapshot(settings) for _ in range(12)
            ])
        self.assertEqual(calls, {"neo4j": 1, "sandbox": 1, "faiss": 1})
        self.assertTrue(all(item == snapshots[0] for item in snapshots))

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
