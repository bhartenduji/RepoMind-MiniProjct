"""Queued work must not outlive the user's repository permission."""

import asyncio

import pytest

from app.api.v1.repositories import _run_indexing
from app.api.v1.workflows import _run_workflow_background
from app.db.engine import get_session_factory
from app.db.models import JobModel, RepositoryModel, WorkflowModel


@pytest.mark.asyncio
async def test_revoked_access_blocks_queued_index_and_workflow(app, monkeypatch, tmp_path):
    monkeypatch.setenv("AUTH_REQUIRED", "true")
    repository_id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    job_id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    workflow_id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
    (tmp_path / "source.py").write_text("def answer(): return 42\n", encoding="utf-8")

    async with get_session_factory()() as session:
        session.add(RepositoryModel(
            id=repository_id, name="Private source", source="local",
            path=str(tmp_path), status="indexing", owner_user_id=None,
        ))
        session.add(JobModel(
            id=job_id, repository_id=repository_id, job_type="indexing",
            status="pending", progress=0.0,
        ))
        session.add(WorkflowModel(
            id=workflow_id, repository_id=repository_id, request="Inspect source",
            status="running", steps_executed=0,
        ))
        await session.commit()

    await _run_indexing(repository_id, job_id, asyncio.Lock(), "former-editor")
    await _run_workflow_background(workflow_id, repository_id, "Inspect source", 5, 60, "former-editor")

    async with get_session_factory()() as session:
        repo = await session.get(RepositoryModel, repository_id)
        job = await session.get(JobModel, job_id)
        workflow = await session.get(WorkflowModel, workflow_id)
        assert repo.status == "registered"
        assert repo.file_count == 0
        assert job.status == "blocked"
        assert job.completed_at is not None
        assert workflow.status == "blocked"
        assert workflow.completed_at is not None
