"""Reviewer usefulness signals are access-scoped and exclude source content."""

from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.api.v1 import auth, reviews
from app.api.v1.auth import SESSION_COOKIE
from app.db.engine import get_session_factory
from app.db.models import WorkspaceResult


@pytest.mark.asyncio
async def test_review_feedback_is_persisted_without_review_source(client, monkeypatch, tmp_path):
    origin = "http://localhost:5173"
    for name, value in {
        "AUTH_REQUIRED": "true", "AUTH_ORIGIN": origin,
        "AUTH_SECRET": "review-feedback-test-secret-over-thirty-two-characters",
        "AUTH_ALLOWED_EMAILS": "", "AUTH_GITHUB_PUBLIC": "false",
        "AUTH_OPEN_REGISTRATION": "true",
        "SMTP_HOST": "smtp.example.org", "SMTP_FROM": "RepoMind <no-reply@example.org>",
    }.items():
        monkeypatch.setenv(name, value)

    sent = {}
    monkeypatch.setattr(auth, "_send_code", lambda settings, email, code: sent.setdefault(email, code))

    async def register(email):
        started = await client.post("/api/v1/auth/email/start", headers={"Origin": origin}, json={"email": email})
        assert started.status_code == 200, started.text
        created_user = await client.post("/api/v1/auth/register", headers={"Origin": origin}, json={
            "email": email, "password": "secure-test-password", "code": sent[email],
        })
        return created_user

    (tmp_path / "module.py").write_text("private source fixture\ndef value(): return 1\n", encoding="utf-8")
    headers = {"Origin": origin}
    owner = await register("review-owner@example.org")
    assert owner.status_code == 200, owner.text
    owner_id = owner.json()["user"]["id"]
    created = await client.post("/api/v1/repositories", headers=headers, json={
        "name": "Feedback fixture", "source": "local", "path": str(tmp_path),
    })
    assert created.status_code == 201, created.text
    repository_id = created.json()["id"]

    async def fake_review(self, context):
        return SimpleNamespace(
            status="success", findings=[{
                "file": "module.py", "line_number": 1, "severity": "medium",
                "category": "correctness", "title": "Review this condition",
                "description": "A concise reviewer-facing finding.",
                "suggestion": "Check the behavior.", "rule_id": "RULE-1",
            }], warnings=[], data={"approval_recommendation": "APPROVE"},
            evidence_references=[],
        )

    monkeypatch.setattr(reviews.CodeReviewerAgent, "execute", fake_review)
    reviewed = await client.post("/api/v1/reviews", headers=headers, json={
        "repository_id": repository_id, "file_path": "module.py",
    })
    assert reviewed.status_code == 200, reviewed.text
    result = reviewed.json()
    assert len(result["id"]) == 36
    finding_id = result["findings"][0]["id"]
    assert len(finding_id) == 36

    async with get_session_factory()() as session:
        record = await session.get(WorkspaceResult, result["id"])
        assert record.record_type == "review_feedback"
        assert record.repository_id == repository_id
        assert record.payload["feedback_version"] == "review_feedback_v1"
        stored = str(record.payload)
        assert "private source fixture" not in stored
        assert "Check the behavior" not in stored
        assert record.payload["feedback"] == []

    feedback_url = f"/api/v1/reviews/{result['id']}/feedback"
    useful = await client.post(feedback_url, headers=headers, json={
        "finding_id": finding_id, "outcome": "useful",
    })
    assert useful.status_code == 200, useful.text
    corrected = await client.post(feedback_url, headers=headers, json={
        "finding_id": finding_id, "outcome": "incorrect",
    })
    assert corrected.status_code == 200, corrected.text
    assert corrected.json()["outcome"] == "incorrect"

    async with get_session_factory()() as session:
        record = await session.get(WorkspaceResult, result["id"])
        assert record.payload["feedback"] == [{
            "finding_id": finding_id,
            "actor_id": owner_id,
            "outcome": "incorrect",
            "updated_at": record.payload["feedback"][0]["updated_at"],
        }]
        events = (await session.scalars(select(WorkspaceResult).where(
            WorkspaceResult.record_type == "review_feedback",
        ))).all()
        assert len(events) == 1

    client.cookies.clear()
    outsider = await register("review-outsider@example.org")
    assert outsider.status_code == 200, outsider.text
    denied = await client.post(feedback_url, headers=headers, json={
        "finding_id": finding_id, "outcome": "useful",
    })
    assert denied.status_code == 404

