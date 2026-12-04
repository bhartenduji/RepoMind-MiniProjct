import pytest
import asyncio
from unittest.mock import AsyncMock

from app.core.config import get_settings
from app.knowledge import service as knowledge
from app.knowledge.graph.factory import TemporaryGraphStore
from app.knowledge.graph.interface import GraphNode
from app.knowledge.graph.networkx_store import NetworkXGraphStore


@pytest.mark.asyncio
async def test_neo4j_recovers_after_starting_in_fallback(tmp_path, monkeypatch):
    fallback = TemporaryGraphStore(tmp_path / "snapshot.json")
    primary = NetworkXGraphStore(tmp_path / "primary.json")
    tick = [100.0]
    monkeypatch.setattr(knowledge, "monotonic", lambda: tick[0])
    monkeypatch.setattr(knowledge, "create_graph_store", AsyncMock(return_value=fallback))
    connect = AsyncMock(side_effect=[ConnectionError("offline"), primary])
    monkeypatch.setattr(knowledge, "connect_neo4j", connect)
    service = knowledge.KnowledgeService(get_settings())
    store = await service.get_graph_store()
    await store.add_nodes_batch([GraphNode("keep", "File"), GraphNode("discard", "File")])
    await store.delete_node("discard")
    tick[0] += 11
    assert await service.get_graph_store() is fallback
    assert await service.get_graph_store() is fallback
    tick[0] += 11
    assert await asyncio.gather(service.get_graph_store(), service.get_graph_store()) == [primary, primary]
    assert connect.await_count == 2
    assert await primary.get_node("keep")
    assert await primary.get_node("discard") is None
    await store.add_node(GraphNode("in-flight", "File"))
    assert await primary.get_node("in-flight")


@pytest.mark.asyncio
async def test_health_endpoint(client):
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] in ["healthy", "degraded", "unhealthy"]
    assert "version" in data
    assert "services" in data


@pytest.mark.asyncio
async def test_capabilities_endpoint(client):
    response = await client.get("/api/v1/capabilities")
    assert response.status_code == 200
    data = response.json()
    assert "models" in data
    assert len(data["models"]) == 7
    assert all(model["availability"] == "available" and model["method"] for model in data["models"])
    assert "agents" in data
    assert len(data["agents"]) == 7
    assert "supported_languages" in data
    assert "python" in data["supported_languages"]
