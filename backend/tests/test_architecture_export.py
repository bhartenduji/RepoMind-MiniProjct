"""The architecture export is reproducible and identifies its indexed snapshot."""

import hashlib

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
