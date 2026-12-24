"""Sensitive workspace actions leave actor-stamped, content-free history."""

from types import SimpleNamespace

import pytest

from app.api.v1 import verification, workflows
from app.db.auth_models import RepositoryAuditEvent
from app.db.engine import get_session_factory
from app.db.models import WorkflowModel
from sqlalchemy import select


@pytest.mark.asyncio
async def test_workspace_actions_record_safe_repository_history(client, monkeypatch, tmp_path):
    origin = "http://localhost:5173"
    for name, value in {
        "AUTH_REQUIRED": "true", "AUTH_ORIGIN": origin,
        "AUTH_SECRET": "action-audit-test-secret-over-thirty-two-characters",
        "AUTH_ALLOWED_EMAILS": "", "AUTH_GITHUB_PUBLIC": "false",
        "AUTH_BOOTSTRAP_ADMIN_ID": "",
    }.items():
        monkeypatch.setenv(name, value)

    executed_workflows = []

    async def skip_workflow(self):
        executed_workflows.append(self.workflow_id)
        return None

    class FakeVerificationService:
        def verify_with_repair_loop(self, **kwargs):
            return SimpleNamespace(
                run_id="verification-audit-fixture", passed=True, status="PASSED",
                attempts_count=1, test_summary={"passed": 1}, iterations=[],
                output_log="private test output", error_message=None,
            )

    monkeypatch.setattr(workflows.WorkflowOrchestrator, "execute", skip_workflow)
    monkeypatch.setattr(verification, "VerificationService", FakeVerificationService)
    (tmp_path / "module.py").write_text("def value():\n    return 1\n", encoding="utf-8")
    headers = {"Origin": origin}

    registered = await client.post("/api/v1/auth/register", headers=headers, json={
        "email": "auditor@example.org", "password": "secure-test-password",
    })
    assert registered.status_code == 200
    actor_id = registered.json()["user"]["id"]
    created = await client.post("/api/v1/repositories", headers=headers, json={
        "name": "Audited workspace", "source": "local", "path": str(tmp_path),
    })
    assert created.status_code == 201
    repository_id = created.json()["id"]

    secret_input = "private diff and command must not be audited"
    review = await client.post("/api/v1/reviews", headers=headers, json={
        "repository_id": repository_id,
        "diff_text": f"--- a/module.py\n+++ b/module.py\n@@ -1,2 +1,2 @@\n-def value(): return 1\n+{secret_input}\n",
    })
    assert review.status_code == 200, review.text
    generated = await client.post("/api/v1/tests/generate", headers=headers, json={
        "repository_id": repository_id, "target_file": "module.py",
    })
    assert generated.status_code == 200, generated.text
    verified = await client.post("/api/v1/verification/run", headers=headers, json={
        "repository_id": repository_id, "command": secret_input,
    })
    assert verified.status_code == 200, verified.text
    started = await client.post("/api/v1/workflows", headers=headers, json={
        "repository_id": repository_id, "request": secret_input,
    })
    assert started.status_code == 201, started.text
    workflow_id = started.json()["workflow_id"]
    cancelled = await client.post(f"/api/v1/workflows/{workflow_id}/cancel", headers=headers)
    assert cancelled.status_code == 200, cancelled.text
    assert (await client.get(f"/api/v1/workflows/{workflow_id}")).json()["status"] == "cancelled"
    await workflows._run_workflow_background(workflow_id, repository_id, secret_input, 50, 300, actor_id)
    assert executed_workflows.count(workflow_id) == 1
    finished = await client.post("/api/v1/workflows", headers=headers, json={
        "repository_id": repository_id, "request": "Already finished work",
    })
    assert finished.status_code == 201
    finished_id = finished.json()["workflow_id"]
    async with get_session_factory()() as session:
        finished_row = await session.get(WorkflowModel, finished_id)
        finished_row.status = "completed"
        await session.commit()
    stale_cancel = await client.post(f"/api/v1/workflows/{finished_id}/cancel", headers=headers)
    assert stale_cancel.status_code == 200
    assert stale_cancel.json()["status"] == "completed"
    assert (await client.get(f"/api/v1/workflows/{finished_id}")).json()["status"] == "completed"
    proposed = await client.post("/api/v1/reviews/proposals", headers=headers, json={
        "repository_id": repository_id, "title": "Audit proposal",
        "description": secret_input, "diff_text": secret_input,
    })
    assert proposed.status_code == 201, proposed.text
    proposal_id = proposed.json()["proposal_id"]
    approved = await client.post(f"/api/v1/reviews/proposals/{proposal_id}/approve", headers=headers, json={})
    assert approved.status_code == 200, approved.text

    async with get_session_factory()() as session:
        events = (await session.scalars(select(RepositoryAuditEvent).where(
            RepositoryAuditEvent.repository_id == repository_id,
        ))).all()
    assert {event.action for event in events} >= {
        "review_completed", "tests_generated", "verification_completed",
        "workflow_requested", "workflow_cancelled", "proposal_created", "proposal_approved",
    }
    assert all(event.actor_id == actor_id for event in events)
    assert sum(event.action == "workflow_cancelled" for event in events) == 1
    assert secret_input not in " ".join(event.detail or "" for event in events)
