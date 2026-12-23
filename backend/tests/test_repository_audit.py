"""Repository lifecycle history is private and contains no credentials."""

import pytest

from app.api.v1.auth import SESSION_COOKIE
from app.api.v1 import repositories
from app.db.auth_models import RepositoryAuditEvent
from app.db.engine import get_session_factory
from sqlalchemy import select


@pytest.mark.asyncio
async def test_repository_audit_records_actor_without_token(monkeypatch, client, tmp_path):
    origin = "http://localhost:5173"
    for name, value in {
        "AUTH_REQUIRED": "true", "AUTH_ORIGIN": origin,
        "AUTH_SECRET": "repository-audit-test-secret-over-thirty-two-characters",
        "AUTH_ALLOWED_EMAILS": "", "AUTH_GITHUB_PUBLIC": "false",
        "AUTH_BOOTSTRAP_ADMIN_ID": "",
    }.items():
        monkeypatch.setenv(name, value)

    async def skip_background_index(*args, **kwargs):
        return None

    monkeypatch.setattr(repositories, "_run_indexing", skip_background_index)
    headers = {"Origin": origin}
    owner = await client.post("/api/v1/auth/register", headers=headers,
                              json={"email": "owner@example.org", "password": "secure-test-password"})
    assert owner.status_code == 200
    owner_id = owner.json()["user"]["id"]
    owner_cookie = client.cookies.get(SESSION_COOKIE)

    secret = "ghp_audit_test_secret"
    created = await client.post("/api/v1/repositories", headers=headers, json={
        "name": "Audited", "source": "local", "path": str(tmp_path), "access_token": secret,
    })
    assert created.status_code == 201
    repository_id = created.json()["id"]
    patched = await client.patch(f"/api/v1/repositories/{repository_id}", headers=headers,
                                 json={"branch": "release", "access_token": secret})
    assert patched.status_code == 200
    queued = await client.post(f"/api/v1/repositories/{repository_id}/index", headers=headers)
    assert queued.status_code == 200

    audit = await client.get(f"/api/v1/repositories/{repository_id}/audit")
    assert audit.status_code == 200
    assert audit.headers["cache-control"] == "no-store"
    events = audit.json()
    assert {event["action"] for event in events} == {
        "repository_created", "repository_updated", "index_requested",
    }
    assert all(event["actor_id"] == owner_id for event in events)
    assert "access_token" in next(event["detail"] for event in events
                                  if event["action"] == "repository_updated")
    assert secret not in audit.text

    client.cookies.clear()
    outsider = await client.post("/api/v1/auth/register", headers=headers,
                                 json={"email": "outsider@example.org", "password": "secure-test-password"})
    assert outsider.status_code == 200
    assert (await client.get(f"/api/v1/repositories/{repository_id}/audit")).status_code == 404

    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE, owner_cookie)
    assert (await client.delete(f"/api/v1/repositories/{repository_id}", headers=headers)).status_code == 204
    async with get_session_factory()() as session:
        rows = (await session.scalars(select(RepositoryAuditEvent).where(
            RepositoryAuditEvent.repository_id == repository_id,
        ))).all()
    assert "repository_removed" in {event.action for event in rows}
