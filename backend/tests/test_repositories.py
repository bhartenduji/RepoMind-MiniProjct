import pytest
import tempfile
import os
from datetime import datetime, timezone
from sqlalchemy import text

from app.db.engine import get_session_factory
from app.db.models import FileModel, JobModel, RepositoryModel, SymbolModel
from app.schemas.repository import RepositoryStatus
from app.knowledge.graph.interface import GraphQueryResult


@pytest.mark.asyncio
async def test_summary_defines_counts_and_identifies_index_snapshot(client):
    with tempfile.TemporaryDirectory() as tmpdir:
        created = await client.post("/api/v1/repositories", json={
            "name": "metric-repo", "source": "local", "path": tmpdir,
        })
        assert created.status_code == 201
        repo_id = created.json()["id"]
        completed_at = datetime.now(timezone.utc)
        async with get_session_factory()() as session:
            repo = await session.get(RepositoryModel, repo_id)
            repo.status = RepositoryStatus.INDEXED.value
            repo.last_indexed_commit = "a" * 40
            source = FileModel(repository_id=repo_id, path="src/app.py", language="python", file_type="source")
            test = FileModel(repository_id=repo_id, path="tests/test_app.py", language="python", file_type="test", parse_error="parse failed")
            session.add_all([source, test])
            await session.flush()
            session.add(SymbolModel(repository_id=repo_id, file_id=source.id,
                                    name="main", qualified_name="main", symbol_type="function",
                                    language="python", start_line=1, end_line=2,
                                    stable_id=f"{repo_id}:src/app.py:python:function:main"))
            job = JobModel(repository_id=repo_id, job_type="indexing", status="completed",
                           completed_at=completed_at)
            session.add(job)
            await session.commit()
            job_id = job.id

        response = await client.get(f"/api/v1/repositories/{repo_id}/summary")
        assert response.status_code == 200
        summary = response.json()
        assert (summary["file_count"], summary["symbol_count"],
                summary["test_file_count"], summary["parse_errors"],
                summary["module_count"]) == (2, 1, 1, 1, 2)
        assert summary["language_distribution"] == {"python": 2}
        assert summary["last_indexed_commit"] == "a" * 40
        assert summary["index_status"] == "indexed"
        assert summary["index_job_id"] == job_id
        assert summary["indexed_at"] is not None
        assert summary["metric_version"] == "repository_summary_v1"
        assert summary["metric_definitions"]["parse_errors"]["denominator"] == "file_count"
        assert "failed before a record" in summary["metric_definitions"]["parse_errors"]["definition"]


@pytest.mark.asyncio
async def test_architecture_read_does_not_start_a_full_rebuild_when_graph_is_missing(client, monkeypatch):
    created = await client.post("/api/v1/repositories", json={
        "name": "graph-rebuild-fixture", "source": "git_url",
        "url": "https://github.com/example/graph-rebuild-fixture",
    })
    assert created.status_code == 201
    repository_id = created.json()["id"]
    async with get_session_factory()() as session:
        repo = await session.get(RepositoryModel, repository_id)
        repo.status = RepositoryStatus.INDEXED.value
        repo.file_count = 27
        repo.last_indexed_commit = "b" * 40
        await session.commit()

    class EmptyGraph:
        async def query_subgraph(self, root_id, max_depth=2):
            assert root_id == repository_id
            return GraphQueryResult()

    class KnowledgeService:
        async def get_graph_store(self):
            return EmptyGraph()

    monkeypatch.setattr("app.api.v1.repositories.get_knowledge_service", lambda: KnowledgeService())
    response = await client.get(f"/api/v1/repositories/{repository_id}/architecture")
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["graph_state"] == "reindex_required"
    assert payload["nodes"] == []
    assert payload["statistics"]["total_nodes"] == 0


@pytest.mark.asyncio
async def test_create_local_repository(client):
    with tempfile.TemporaryDirectory() as tmpdir:
        response = await client.post("/api/v1/repositories", json={
            "name": "test-repo",
            "source": "local",
            "path": tmpdir,
            "description": "A test repository"
        })
        assert response.status_code == 201
        data = response.json()
        assert data["name"] == "test-repo"
        assert data["source"] == "local"
        assert data["status"] == "registered"
        assert "id" in data


@pytest.mark.asyncio
async def test_list_repositories(client):
    response = await client.get("/api/v1/repositories")
    assert response.status_code == 200
    data = response.json()
    assert "repositories" in data
    assert "total" in data


@pytest.mark.asyncio
async def test_get_repository_not_found(client):
    response = await client.get("/api/v1/repositories/nonexistent")
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_create_local_repo_invalid_path(client):
    response = await client.post("/api/v1/repositories", json={
        "name": "bad-repo",
        "source": "local",
        "path": "/nonexistent/path/that/doesnt/exist"
    })
    assert response.status_code == 422


@pytest.mark.asyncio 
async def test_path_traversal_rejected(client):
    response = await client.post("/api/v1/repositories", json={
        "name": "evil-repo",
        "source": "local",
        "path": "../../etc/passwd"
    })
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_create_and_get_repository(client):
    with tempfile.TemporaryDirectory() as tmpdir:
        create_resp = await client.post("/api/v1/repositories", json={
            "name": "my-project",
            "source": "local",
            "path": tmpdir
        })
        assert create_resp.status_code == 201
        repo_id = create_resp.json()["id"]
        
        get_resp = await client.get(f"/api/v1/repositories/{repo_id}")
        assert get_resp.status_code == 200
        assert get_resp.json()["id"] == repo_id
        assert get_resp.json()["name"] == "my-project"


@pytest.mark.asyncio
async def test_status_reports_index_job_separately_from_other_jobs(client):
    with tempfile.TemporaryDirectory() as tmpdir:
        created = await client.post("/api/v1/repositories", json={
            "name": "progress-repo", "source": "local", "path": tmpdir,
        })
        repo_id = created.json()["id"]
        async with get_session_factory()() as session:
            session.add(JobModel(repository_id=repo_id, job_type="indexing", status="running", progress=0.5))
            session.add(JobModel(repository_id=repo_id, job_type="analysis", status="completed", progress=1.0))
            await session.commit()
        response = await client.get(f"/api/v1/repositories/{repo_id}/status")
        assert response.status_code == 200
        assert response.json()["latest_index_job"]["progress"] == 0.5


@pytest.mark.asyncio
async def test_delete_repository(client):
    with tempfile.TemporaryDirectory() as tmpdir:
        create_resp = await client.post("/api/v1/repositories", json={
            "name": "deletable-repo",
            "source": "local",
            "path": tmpdir
        })
        repo_id = create_resp.json()["id"]
        
        del_resp = await client.delete(f"/api/v1/repositories/{repo_id}")
        assert del_resp.status_code == 204
        
        # Should now be "not found" (soft deleted)
        get_resp = await client.get(f"/api/v1/repositories/{repo_id}")
        assert get_resp.status_code == 404


@pytest.mark.asyncio
async def test_create_and_patch_repository_with_token(client):
    with tempfile.TemporaryDirectory() as tmpdir:
        resp = await client.post("/api/v1/repositories", json={
            "name": "token-repo",
            "source": "local",
            "path": tmpdir,
            "access_token": "ghp_secrettoken123"
        })
        assert resp.status_code == 201
        data = resp.json()
        assert data["has_access_token"] is True
        repo_id = data["id"]

        async with get_session_factory()() as session:
            stored = (await session.execute(text(
                "SELECT access_token FROM repositories WHERE id = :id"
            ), {"id": repo_id})).scalar_one()
        assert stored.startswith("rmenc:v1:")
        assert "ghp_secrettoken123" not in stored

        patch_resp = await client.patch(f"/api/v1/repositories/{repo_id}", json={
            "description": "Updated repository description",
            "branch": "develop",
        })
        assert patch_resp.status_code == 200
        patch_data = patch_resp.json()
        assert patch_data["description"] == "Updated repository description"
        assert patch_data["branch"] == "develop"

        revoked = await client.patch(f"/api/v1/repositories/{repo_id}", json={
            "access_token": "",
        })
        assert revoked.status_code == 200
        assert revoked.json()["has_access_token"] is False


@pytest.mark.asyncio
async def test_list_repository_files_empty(client):
    with tempfile.TemporaryDirectory() as tmpdir:
        resp = await client.post("/api/v1/repositories", json={
            "name": "files-repo",
            "source": "local",
            "path": tmpdir
        })
        repo_id = resp.json()["id"]

        files_resp = await client.get(f"/api/v1/repositories/{repo_id}/files")
        assert files_resp.status_code == 200
        files_data = files_resp.json()
        assert "files" in files_data
        assert files_data["total"] == 0
        assert files_data["repository_id"] == repo_id

