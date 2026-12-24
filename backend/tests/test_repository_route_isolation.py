"""Every private repository view must apply the same access boundary."""

import json
import pytest

from app.api.v1.auth import SESSION_COOKIE


ORIGIN = {"Origin": "http://localhost:5173"}


@pytest.mark.asyncio
async def test_private_repository_views_reject_other_accounts(client, monkeypatch):
    for name, value in {
        "AUTH_REQUIRED": "true",
        "AUTH_ORIGIN": ORIGIN["Origin"],
        "AUTH_SECRET": "route-isolation-test-secret-over-thirty-two-characters",
        "AUTH_ALLOWED_EMAILS": "",
        "AUTH_GITHUB_PUBLIC": "false",
        "AUTH_OPEN_REGISTRATION": "false",
    }.items():
        monkeypatch.setenv(name, value)

    owner = await client.post("/api/v1/auth/register", headers=ORIGIN, json={
        "email": "route-owner@example.org", "password": "secure-test-password",
    })
    assert owner.status_code == 200
    owner_cookie = client.cookies.get(SESSION_COOKIE)
    created = await client.post("/api/v1/repositories", headers=ORIGIN, json={
        "name": "Private route fixture", "source": "git_url",
        "url": "https://github.com/example/private-route-fixture",
    })
    assert created.status_code == 201
    repository_id = created.json()["id"]

    client.cookies.clear()
    outsider = await client.post("/api/v1/auth/register", headers=ORIGIN, json={
        "email": "route-outsider@example.org", "password": "secure-test-password",
    })
    assert outsider.status_code == 200
    base = f"/api/v1/repositories/{repository_id}"
    paths = [
        base, f"{base}/status", f"{base}/summary", f"{base}/files",
        f"{base}/architecture", f"{base}/architecture/export",
        f"{base}/er-diagram", f"{base}/routes",
        f"{base}/workspace", f"{base}/report", f"{base}/report/markdown",
        f"{base}/report/pdf", f"{base}/report/html", f"{base}/history",
        f"{base}/git-insights", f"{base}/audit",
        f"/api/v1/verification/repositories/{repository_id}/runs",
        f"/api/v1/projects/{repository_id}/health",
        f"/api/v1/teams/repositories/{repository_id}/shares",
    ]
    for path in paths:
        response = await client.get(path)
        assert response.status_code == 404, (path, response.status_code, response.text[:200])

    actions = [
        ("/api/v1/analysis/ask", {"repository_id": repository_id, "question": "Explain auth"}),
        ("/api/v1/intelligence/impact", {"repository_id": repository_id, "diff_text": "diff"}),
        ("/api/v1/intelligence/architecture", {"repository_id": repository_id}),
        ("/api/v1/intelligence/risk", {"repository_id": repository_id}),
        ("/api/v1/workflows", {"repository_id": repository_id, "request": "Review auth"}),
        ("/api/v1/verification/run", {"repository_id": repository_id, "command": "pytest -q"}),
        ("/api/v1/reviews", {"repository_id": repository_id, "file_path": "auth.py"}),
        ("/api/v1/tests/generate", {"repository_id": repository_id, "target_file": "auth.py"}),
        ("/api/v1/reviews/proposals", {"repository_id": repository_id, "title": "Change",
                                        "description": "Test", "diff_text": "diff"}),
    ]
    for path, payload in actions:
        response = await client.post(path, headers=ORIGIN, json=payload)
        assert response.status_code == 404, (path, response.status_code, response.text[:200])

    # FastAPI accepts +json media types. The access guard must parse the same
    # body the endpoint accepts before running verification.
    alternate_json_type = await client.post(
        "/api/v1/verification/run",
        headers={**ORIGIN, "Content-Type": "application/vnd.repomind+json"},
        content=json.dumps({"repository_id": repository_id, "command": "pytest -q"}),
    )
    assert alternate_json_type.status_code == 404, alternate_json_type.text[:200]

    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE, owner_cookie)
    assert (await client.get(base)).status_code == 200
