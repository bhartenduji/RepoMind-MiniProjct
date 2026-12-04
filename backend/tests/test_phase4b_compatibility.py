import asyncio
import hashlib
import time
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from starlette.requests import Request
from sqlalchemy import select

from app.api.v1 import auth, verification as verification_api
from app.core.config import Settings
from app.db.auth_models import AuthSession, AuthUser
from app.db.engine import get_session_factory
from app.db.models import JobModel, RepositoryModel, SymbolModel, WorkflowModel, WorkspaceResult
from app.knowledge.index_builder import IndexBuilder
from app.orchestration.workflow import WorkflowOrchestrator
from app.parsers.treesitter import SymbolExtractor
from app.sandbox import docker_sandbox
from app.sandbox.docker_sandbox import DockerEngineStatus, DockerSandbox


async def _seed_repo(path: str | None = None, status: str = "registered") -> str:
    factory = get_session_factory()
    async with factory() as session:
        repo = RepositoryModel(
            name=f"phase4b-{uuid.uuid4().hex[:8]}",
            source="local",
            path=path,
            status=status,
        )
        session.add(repo)
        await session.commit()
        await session.refresh(repo)
        return repo.id


@pytest.mark.asyncio
async def test_proposal_is_durable_and_decisions_are_single_use(client, tmp_path):
    repository_id = await _seed_repo(str(tmp_path))
    response = await client.post("/api/v1/reviews/proposals", json={
        "repository_id": repository_id,
        "title": "Persisted proposal",
        "description": "Compatibility check",
        "diff_text": "--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-x=1\n+x=2\n",
    })
    assert response.status_code == 201
    proposal_id = response.json()["proposal_id"]

    fetched = await client.get(f"/api/v1/reviews/proposals/{proposal_id}")
    assert fetched.status_code == 200
    assert fetched.json()["title"] == "Persisted proposal"

    approved = await client.post(
        f"/api/v1/reviews/proposals/{proposal_id}/approve",
        json={"reviewer": "test-reviewer", "comments": "Recorded"},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "APPROVED"

    conflict = await client.post(
        f"/api/v1/reviews/proposals/{proposal_id}/reject",
        json={"reviewer": "other-reviewer"},
    )
    assert conflict.status_code == 409

    factory = get_session_factory()
    async with factory() as session:
        record = await session.get(WorkspaceResult, proposal_id)
        assert record is not None
        assert record.revision == 2
        assert record.payload["status"] == "APPROVED"


@pytest.mark.asyncio
async def test_verification_requires_a_real_repository(client):
    response = await client.post("/api/v1/verification/run", json={"repository_id": "default"})
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_verification_lookup_uses_persisted_record(client, monkeypatch, tmp_path):
    repository_id = await _seed_repo(str(tmp_path))
    run_id = str(uuid.uuid4())

    def fake_verify(self, **kwargs):
        assert Path(kwargs["workspace_path"]).resolve() == tmp_path.resolve()
        return SimpleNamespace(
            run_id=run_id,
            passed=False,
            status="BLOCKED",
            attempts_count=1,
            test_summary={"total": 0},
            iterations=[],
            output_log="Docker unavailable",
            error_message="Docker unavailable",
        )

    monkeypatch.setattr(verification_api.VerificationService, "verify_with_repair_loop", fake_verify)
    response = await client.post("/api/v1/verification/run", json={
        "repository_id": repository_id,
        "command": "pytest",
    })
    assert response.status_code == 200
    assert response.json()["status"] == "BLOCKED"

    fetched = await client.get(f"/api/v1/verification/{run_id}")
    assert fetched.status_code == 200
    assert fetched.json()["error_message"] == "Docker unavailable"


@pytest.mark.asyncio
async def test_repository_index_reservation_and_status_progress(client):
    repository_id = await _seed_repo(status="indexing")
    factory = get_session_factory()
    async with factory() as session:
        session.add(JobModel(
            repository_id=repository_id,
            job_type="indexing",
            status="running",
            progress=0.37,
        ))
        await session.commit()

    duplicate = await client.post(f"/api/v1/repositories/{repository_id}/index")
    assert duplicate.status_code == 409

    status = await client.get(f"/api/v1/repositories/{repository_id}/status")
    assert status.status_code == 200
    assert status.json()["latest_job"]["progress"] == pytest.approx(0.37)
    assert status.json()["pipeline"]["index"] == "running"


@pytest.mark.asyncio
async def test_index_keeps_same_line_symbols_distinct_after_reindex(client, monkeypatch, tmp_path):
    async def skip_knowledge_index(*args, **kwargs):
        pass

    monkeypatch.setattr(IndexBuilder, "build_for_repository", skip_knowledge_index)
    source = tmp_path / "widget.js"
    code = "class Widget { draw() { return 1; } draw() { return 2; } draw() { return 3; } }\n"
    source.write_text(code, encoding="utf-8")
    repo_id = await _seed_repo(str(tmp_path))

    async def index_and_get_draw_ids():
        response = await client.post(f"/api/v1/repositories/{repo_id}/index")
        assert response.status_code == 200
        status = await client.get(f"/api/v1/repositories/{repo_id}/status")
        assert status.json()["latest_job"]["status"] == "completed"
        async with get_session_factory()() as session:
            ids = await session.scalars(select(SymbolModel.stable_id).where(
                SymbolModel.repository_id == repo_id,
                SymbolModel.qualified_name == "Widget.draw",
            ))
            return list(ids)

    first_ids = await index_and_get_draw_ids()
    assert len(first_ids) == len(set(first_ids)) == 3
    source.write_text(code + "// comment\n", encoding="utf-8")
    assert set(await index_and_get_draw_ids()) == set(first_ids)


@pytest.mark.asyncio
@pytest.mark.parametrize("app", ["file"], indirect=True)
async def test_indexing_keeps_inventory_readable_and_queues_another_repo(client, monkeypatch, tmp_path):
    for name in ("first", "second"):
        folder = tmp_path / name
        folder.mkdir()
        (folder / "example.py").write_text("def answer():\n    return 42\n", encoding="utf-8")
    first_id = await _seed_repo(str(tmp_path / "first"))
    second_id = await _seed_repo(str(tmp_path / "second"))
    first_building = asyncio.Event()
    first_release = asyncio.Event()
    builds = []

    async def build_for_repository(self, repository_id, session, **kwargs):
        assert not session.in_transaction()
        builds.append(repository_id)
        if repository_id == first_id:
            first_building.set()
            await first_release.wait()

    monkeypatch.setattr(IndexBuilder, "build_for_repository", build_for_repository)
    first = asyncio.create_task(client.post(f"/api/v1/repositories/{first_id}/index"))
    second = None
    try:
        await asyncio.wait_for(first_building.wait(), timeout=4)
        second = asyncio.create_task(client.post(f"/api/v1/repositories/{second_id}/index"))
        first_inventory = await client.get(f"/api/v1/repositories/{first_id}/files")
        assert first_inventory.status_code == 200
        assert first_inventory.json()["total"] == 1
        async with asyncio.timeout(4):
            while True:
                status = (await client.get(f"/api/v1/repositories/{second_id}/status")).json()
                if status["latest_job"]:
                    assert status["latest_job"]["status"] == "pending"
                    break
                await asyncio.sleep(0.01)
        assert builds == [first_id]
    finally:
        first_release.set()
        pending = [first] if second is None else [first, second]
        results = await asyncio.wait_for(asyncio.gather(*pending), timeout=8)
    assert [result.status_code for result in results] == [200, 200]
    assert builds == [first_id, second_id]


@pytest.mark.asyncio
async def test_workflow_progress_snapshot_is_persisted_and_exposed(client):
    repository_id = await _seed_repo()
    workflow_id = str(uuid.uuid4())
    factory = get_session_factory()
    async with factory() as session:
        session.add(WorkflowModel(
            id=workflow_id,
            repository_id=repository_id,
            request="Inspect this repository",
            status="running",
        ))
        await session.commit()
        orchestrator = WorkflowOrchestrator(
            workflow_id=workflow_id,
            repository_id=repository_id,
            user_request="Inspect this repository",
            session=session,
        )
        orchestrator.state.current_phase = "analyze"
        orchestrator.state.agent_outputs["repository_explorer"] = {"status": "success"}
        await orchestrator._persist_to_db("running")

    response = await client.get(f"/api/v1/workflows/{workflow_id}")
    assert response.status_code == 200
    marker = response.json()["agent_outputs"]["__progress__"]
    assert marker["phase"] == "analyze"
    assert marker["status"] == "running"


def test_javascript_and_tsx_arrow_symbols_are_indexed():
    js = SymbolExtractor(repo_id="test", file_path="app.js").extract(
        "function start() { return true; }\nconst renderHeader = (title) => title;\n",
        "javascript",
    )
    assert "renderHeader" in {symbol.name for symbol in js}

    tsx = SymbolExtractor(repo_id="test", file_path="View.tsx").extract(
        "export const View = () => <div />;\n",
        "typescript",
    )
    assert "View" in {symbol.name for symbol in tsx}


def test_sandbox_never_falls_back_to_a_host_process(monkeypatch, tmp_path):
    settings = Settings(
        docker_sandbox_enabled=True,
        local_sandbox_fallback=True,
        sandbox_timeout_seconds=10,
        sandbox_memory_limit="512m",
        sandbox_cpu_limit=1.0,
    )
    monkeypatch.setattr(docker_sandbox, "get_settings", lambda: settings)
    monkeypatch.setattr(
        docker_sandbox,
        "check_docker_engine",
        lambda: DockerEngineStatus(installed=True, running=False, message="unavailable"),
    )
    result = DockerSandbox(enabled=True).execute_in_sandbox(
        "pytest",
        tmp_path,
        allow_local_fallback=True,
    )
    assert result.status == "BLOCKED"
    assert result.diagnostics["reason"] == "docker_daemon_unavailable_or_disabled"


def test_sandbox_rejects_injected_path_traversal(monkeypatch, tmp_path):
    settings = Settings(docker_sandbox_enabled=True)
    monkeypatch.setattr(docker_sandbox, "get_settings", lambda: settings)
    result = DockerSandbox(enabled=True).execute_in_sandbox(
        "pytest",
        tmp_path,
        files_to_copy={"../../outside.py": "print('no')"},
    )
    assert result.status == "COMMAND_NOT_ALLOWED"


def _request(method: str, cookie: str | None = None) -> Request:
    headers = [(b"origin", b"http://127.0.0.1:5175")]
    if cookie:
        headers.append((b"cookie", f"repomind_session={cookie}".encode()))
    return Request({
        "type": "http",
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": "/api/v1/reviews/proposals/test/approve",
        "raw_path": b"/api/v1/reviews/proposals/test/approve",
        "query_string": b"",
        "headers": headers,
        "server": ("127.0.0.1", 5175),
        "client": ("127.0.0.1", 42000),
    })


@pytest.mark.asyncio
async def test_auth_enabled_rejects_missing_session_in_isolated_settings(monkeypatch, app):
    settings = Settings(auth_required=True, auth_origin="http://127.0.0.1:5175", auth_secret="x" * 32)
    monkeypatch.setattr(auth, "get_settings", lambda: settings)
    factory = get_session_factory()
    async with factory() as session:
        with pytest.raises(HTTPException) as exc:
            await auth.require_session(_request("POST"), session)
    assert exc.value.status_code == 401


@pytest.mark.asyncio
async def test_auth_enabled_accepts_database_session_in_isolated_settings(monkeypatch, app):
    settings = Settings(
        auth_required=True, auth_origin="http://127.0.0.1:5175", auth_secret="x" * 32,
        auth_allowed_emails="reviewer@example.test", auth_github_public=False,
    )
    monkeypatch.setattr(auth, "get_settings", lambda: settings)
    token = "isolated-phase4b-session-token"
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    factory = get_session_factory()
    async with factory() as session:
        session.add(AuthUser(id=str(uuid.uuid4()), email="reviewer@example.test", provider="email",
                             created_at=int(time.time()), last_login_at=int(time.time())))
        session.add(AuthSession(
            token_hash=token_hash,
            email="reviewer@example.test",
            provider="email",
            expires=int(time.time()) + 3600,
        ))
        await session.commit()
        assert await auth.require_session(_request("POST", token), session) is None
