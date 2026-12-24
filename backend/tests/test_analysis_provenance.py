import tempfile
from datetime import datetime, timezone

import pytest

from app.core.analysis_provenance import analysis_provenance
from app.db.engine import get_session_factory
from app.db.models import JobModel, RepositoryModel
from app.schemas.repository import RepositoryStatus


@pytest.mark.asyncio
async def test_analysis_provenance_identifies_the_index_snapshot(client):
    with tempfile.TemporaryDirectory() as path:
        created = await client.post("/api/v1/repositories", json={
            "name": "provenance-fixture", "source": "local", "path": path,
        })
        assert created.status_code == 201
        repository_id = created.json()["id"]
        completed_at = datetime.now(timezone.utc)
        async with get_session_factory()() as session:
            repo = await session.get(RepositoryModel, repository_id)
            repo.status = RepositoryStatus.INDEXED.value
            repo.last_indexed_commit = "c" * 40
            job = JobModel(repository_id=repository_id, job_type="indexing",
                           status="completed", completed_at=completed_at)
            session.add(job)
            await session.commit()
            job_id = job.id

        async with get_session_factory()() as session:
            provenance = await analysis_provenance(
                session,
                engine="architecture_intelligence",
                engine_version="fixture-1",
                source_scope="repository_snapshot",
                repository_id=repository_id,
                source_locations=["src/main.py", "src/main.py"],
            )
        assert provenance.repository_id == repository_id
        assert provenance.indexed_commit == "c" * 40
        assert provenance.index_status == "indexed"
        assert provenance.index_job_id == job_id
        assert provenance.indexed_at == completed_at
        assert provenance.source_locations == ["src/main.py"]


@pytest.mark.asyncio
async def test_analysis_provenance_without_a_repository_has_no_snapshot_claim(client):
    async with get_session_factory()() as session:
        provenance = await analysis_provenance(
            session,
            engine="patch_intelligence",
            engine_version="fixture-1",
            source_scope="submitted_diff",
            source_locations=["src/changed.py"],
        )
    assert provenance.repository_id is None
    assert provenance.indexed_commit is None
    assert provenance.index_job_id is None
    assert provenance.source_locations == ["src/changed.py"]
