"""The architecture export is reproducible and identifies its indexed snapshot."""

import hashlib
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from app.api.v1 import repositories
from app.schemas.repository import (
    ArchitectureEdge, ArchitectureNode, RepositoryArchitectureResponse,
)


@pytest.mark.asyncio
async def test_architecture_export_has_stable_order_and_commit(client, monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "false")
    calls = 0

    async def graph_for_export(repository_id, session):
        nonlocal calls
        calls += 1
        nodes = [
            ArchitectureNode(id="z", label="Module", properties={"path": "z.py"}),
            ArchitectureNode(id="a", label="Module", properties={"path": "a.py"}),
        ]
        edges = [
            ArchitectureEdge(source_id="z", target_id="a", relationship="IMPORTS"),
            ArchitectureEdge(source_id="a", target_id="z", relationship="CALLS"),
        ]
        if calls % 2 == 0:
            nodes.reverse()
            edges.reverse()
        return RepositoryArchitectureResponse(
            repository_id=repository_id, indexed_commit="abc123", index_status="indexed",
            nodes=nodes, edges=edges,
        )

    monkeypatch.setattr(repositories, "get_repository_architecture", graph_for_export)
    url = "/api/v1/repositories/fixture/architecture/export"
    first = await client.get(url)
    second = await client.get(url)
    assert first.status_code == second.status_code == 200
    assert first.content == second.content
    assert first.json()["indexed_commit"] == "abc123"
    assert first.json()["format"] == "repomind-architecture-v1"
    assert [node["id"] for node in first.json()["nodes"]] == ["a", "z"]
    assert first.headers["etag"] == '"' + hashlib.sha256(first.content).hexdigest() + '"'
    assert first.headers["cache-control"] == "private, no-store"


@pytest.mark.asyncio
async def test_architecture_snapshot_includes_versioned_metrics_and_index_identity(monkeypatch):
    from app.api.v1.repositories import get_repository_architecture
    from app.knowledge.graph.interface import GraphNode, GraphEdge, GraphQueryResult

    completed_at = datetime(2026, 12, 24, 8, 0, tzinfo=timezone.utc)
    job = SimpleNamespace(id="index-job-1", completed_at=completed_at)

    class FakeSession:
        async def get(self, model, repository_id):
            return SimpleNamespace(
                id=repository_id, status="indexed", last_indexed_commit="a" * 40,
            )

        async def scalars(self, statement):
            return SimpleNamespace(first=lambda: job)

    class FakeGraphStore:
        async def query_subgraph(self, repository_id, max_depth):
            assert max_depth == 5
            return GraphQueryResult(
                nodes=[GraphNode(id="repo", label="Repository", properties={})],
                edges=[GraphEdge(source_id="repo", target_id="repo", relationship="CONTAINS", properties={})],
            )

    class FakeKnowledge:
        async def get_graph_store(self):
            return FakeGraphStore()

    monkeypatch.setattr("app.api.v1.repositories.get_knowledge_service", lambda: FakeKnowledge())
    response = await get_repository_architecture("repo-1", FakeSession())
    assert response.metric_version == "repository_architecture_v1"
    assert response.indexed_commit == "a" * 40
    assert response.index_job_id == "index-job-1"
    assert response.indexed_at == completed_at
    assert response.graph_depth_limit == 5
    assert response.statistics.total_nodes == 1
    assert response.statistics.total_edges == 1
    assert response.metric_definitions["total_edges"]["unit"] == "graph relationships"
