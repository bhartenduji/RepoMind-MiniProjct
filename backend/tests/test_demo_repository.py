"""The sample is visible to signed-in users without granting write access."""

import pytest

from app.api.v1.auth import SESSION_COOKIE
from app.db.engine import get_session_factory
from app.db.models import JobModel, RepositoryModel
from app.demo import DEMO_REPOSITORY_ID
from app.demo import ensure_demo_repository
from app.db.models import FileModel, SymbolModel
from sqlalchemy import func, select

BASE = "/api/v1"
HEADERS = {"Origin": "http://localhost:5173"}


@pytest.mark.asyncio
async def test_demo_is_shared_read_only_without_exposing_private_repositories(client, monkeypatch):
    for name, value in {
        "AUTH_REQUIRED": "true",
        "AUTH_ORIGIN": HEADERS["Origin"],
        "AUTH_SECRET": "demo-permissions-test-secret-over-thirty-two-characters",
        "AUTH_ALLOWED_EMAILS": "",
        "AUTH_GITHUB_PUBLIC": "false",
    }.items():
        monkeypatch.setenv(name, value)

    async with get_session_factory()() as session:
        session.add(RepositoryModel(
            id=DEMO_REPOSITORY_ID, name="Atlas Notes (Demo)", source="local",
            path="/demo", status="indexed", owner_user_id=None,
        ))
        await session.commit()

    for user in ("alice", "bob"):
        client.cookies.clear()
        response = await client.post(f"{BASE}/auth/register", headers=HEADERS,
                                     json={"email": f"{user}@example.org", "password": "secure-test-password"})
        assert response.status_code == 200
        assert client.cookies.get(SESSION_COOKIE)

        listing = await client.get(f"{BASE}/repositories")
        assert listing.status_code == 200
        assert listing.json()["total"] == 1
        assert listing.json()["repositories"][0]["is_demo"] is True
        assert (await client.get(f"{BASE}/repositories/{DEMO_REPOSITORY_ID}")).status_code == 200
        assert (await client.get(f"{BASE}/teams/repositories/access")).json()[DEMO_REPOSITORY_ID] == "viewer"
        assert (await client.post(f"{BASE}/repositories/{DEMO_REPOSITORY_ID}/index", headers=HEADERS)).status_code == 403
        assert (await client.patch(f"{BASE}/repositories/{DEMO_REPOSITORY_ID}", headers=HEADERS,
                                   json={"name": "Changed"})).status_code == 403
        assert (await client.delete(f"{BASE}/repositories/{DEMO_REPOSITORY_ID}", headers=HEADERS)).status_code == 403


@pytest.mark.asyncio
async def test_demo_seed_indexes_real_files_and_symbols(app, monkeypatch):
    async def skip_knowledge_build(self, repository_id, session, **kwargs):
        return {"repository_id": repository_id}

    monkeypatch.setattr(
        "app.knowledge.index_builder.IndexBuilder.build_for_repository",
        skip_knowledge_build,
    )
    await ensure_demo_repository()
    async with get_session_factory()() as session:
        repo = await session.get(RepositoryModel, DEMO_REPOSITORY_ID)
        assert repo is not None
        assert repo.status == "indexed"
        assert repo.file_count >= 5
        assert repo.symbol_count >= 3
        paths = (await session.scalars(select(FileModel.path).where(
            FileModel.repository_id == DEMO_REPOSITORY_ID))).all()
        assert "app/api.py" in paths
        assert "app/service.py" in paths
        assert await session.scalar(select(func.count(SymbolModel.id)).where(
            SymbolModel.repository_id == DEMO_REPOSITORY_ID)) == repo.symbol_count
        job = await session.scalar(select(JobModel).where(
            JobModel.repository_id == DEMO_REPOSITORY_ID,
            JobModel.job_type == "indexing",
        ))
        assert job.status == "completed"
        assert job.completed_at is not None

    await ensure_demo_repository()
    async with get_session_factory()() as session:
        assert await session.scalar(select(func.count(RepositoryModel.id)).where(
            RepositoryModel.id == DEMO_REPOSITORY_ID)) == 1
        assert await session.scalar(select(func.count(JobModel.id)).where(
            JobModel.repository_id == DEMO_REPOSITORY_ID,
            JobModel.job_type == "indexing",
        )) == 1
