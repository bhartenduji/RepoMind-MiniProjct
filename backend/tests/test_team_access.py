"""End-to-end permission checks across private repository and team routes."""

import pytest
import time
from sqlalchemy import select

from app.db.auth_models import TeamInvitation
from app.db.engine import get_session_factory

from app.api.v1.auth import SESSION_COOKIE

BASE = "/api/v1"
HEADERS = {"Origin": "http://localhost:5173"}


@pytest.fixture
def open_auth_settings(monkeypatch):
    for name, value in {
        "AUTH_REQUIRED": "true", "AUTH_ORIGIN": HEADERS["Origin"],
        "AUTH_SECRET": "team-permissions-test-secret-over-thirty-two-characters",
        "AUTH_ALLOWED_EMAILS": "", "AUTH_GITHUB_PUBLIC": "false",
        "AUTH_BOOTSTRAP_ADMIN_ID": "",
    }.items():
        monkeypatch.setenv(name, value)


@pytest.mark.asyncio
async def test_team_shares_enforce_owner_editor_viewer_and_revocation(open_auth_settings, client, monkeypatch):
    tokens = {}
    ids = {}
    async def register(name):
        client.cookies.clear()
        email = f"{name}@example.org"
        response = await client.post(f"{BASE}/auth/register", headers=HEADERS,
                                     json={"email": email, "password": "secure-test-password"})
        assert response.status_code == 200
        tokens[name] = client.cookies.get(SESSION_COOKIE)
        ids[name] = response.json()["user"]["id"]

    def as_user(name):
        client.cookies.clear()
        client.cookies.set(SESSION_COOKIE, tokens[name])

    for name in ("admin", "lead", "owner", "viewer", "outsider"):
        await register(name)
    monkeypatch.setenv("AUTH_BOOTSTRAP_ADMIN_ID", ids["admin"])

    as_user("viewer")
    assert (await client.post(f"{BASE}/teams", headers=HEADERS, json={"name": "Denied"})).status_code == 403
    as_user("lead")
    assert (await client.post(f"{BASE}/auth/access/request", headers=HEADERS,
                              json={"requested_role": "team_lead"})).status_code == 200
    as_user("admin")
    assert (await client.post(f"{BASE}/auth/access/requests/{ids['lead']}", headers=HEADERS,
                              json={"requested_role": "team_lead", "approve": True})).status_code == 200
    assert (await client.get(f"{BASE}/auth/access/users")).status_code == 200
    as_user("lead")
    team = await client.post(f"{BASE}/teams", headers=HEADERS, json={"name": "Platform"})
    assert team.status_code == 201
    team_id = team.json()["id"]
    assert (await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                            json={"email": "future-lead@example.org", "role": "team_lead"})).status_code == 403
    assert (await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                            json={"email": "invalid", "role": "developer"})).status_code == 422
    invited = await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                               json={"email": "newbie@example.org", "role": "developer"})
    assert invited.status_code == 200
    assert invited.json()["pending"] is True
    await register("newbie")
    pending = (await client.get(f"{BASE}/teams/invitations")).json()
    assert len(pending) == 1
    invitation_id = pending[0]["id"]
    assert (await client.get(f"{BASE}/teams")).json() == []
    as_user("outsider")
    assert (await client.post(f"{BASE}/teams/invitations/{invitation_id}/accept", headers=HEADERS)).status_code == 404
    as_user("newbie")
    assert (await client.post(f"{BASE}/teams/invitations/{invitation_id}/accept", headers=HEADERS)).status_code == 200
    assert (await client.post(f"{BASE}/teams/invitations/{invitation_id}/accept", headers=HEADERS)).status_code == 404
    as_user("lead")
    listed = await client.get(f"{BASE}/teams/{team_id}/members", headers=HEADERS)
    assert any(member["email"] == "newbie@example.org" and not member["pending"] for member in listed.json())
    for name in ("owner", "viewer"):
        added = await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                                 json={"email": f"{name}@example.org", "role": "developer"})
        assert added.status_code == 200
    assert (await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                             json={"email": "owner@example.org", "role": "team_lead"})).status_code == 403
    assert (await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                             json={"email": "lead@example.org", "role": "developer"})).status_code == 409

    as_user("owner")
    created = await client.post(f"{BASE}/repositories", headers=HEADERS,
                                json={"name": "Private", "source": "git_url",
                                      "url": "https://github.com/example/private"})
    assert created.status_code == 201
    repo_id = created.json()["id"]
    as_user("viewer")
    assert (await client.get(f"{BASE}/repositories")).json()["total"] == 0
    assert (await client.get(f"{BASE}/repositories/{repo_id}")).status_code == 404
    assert (await client.get(f"{BASE}/teams/repositories/{repo_id}/shares")).status_code == 404
    as_user("owner")
    shared = await client.put(f"{BASE}/teams/repositories/{repo_id}/shares", headers=HEADERS,
                              json={"team_id": team_id, "permission": "viewer"})
    assert shared.status_code == 200
    as_user("viewer")
    assert (await client.get(f"{BASE}/repositories")).json()["total"] == 1
    assert (await client.get(f"{BASE}/projects/default/health")).json()["repositories"] == 1
    assert (await client.get(f"{BASE}/repositories/{repo_id}")).status_code == 200
    assert (await client.get(f"{BASE}/teams/repositories/access")).json()[repo_id] == "viewer"
    assert (await client.patch(f"{BASE}/repositories/{repo_id}", headers=HEADERS,
                               json={"name": "Stolen"})).status_code == 403
    assert (await client.post(f"{BASE}/repositories/{repo_id}/index", headers=HEADERS)).status_code == 403
    as_user("outsider")
    assert (await client.get(f"{BASE}/repositories")).json()["total"] == 0
    assert (await client.get(f"{BASE}/repositories/{repo_id}")).status_code == 404
    as_user("owner")
    assert (await client.put(f"{BASE}/teams/repositories/{repo_id}/shares", headers=HEADERS,
                             json={"team_id": team_id, "permission": "editor"})).status_code == 200
    as_user("viewer")
    assert (await client.get(f"{BASE}/teams/repositories/access")).json()[repo_id] == "editor"
    assert (await client.patch(f"{BASE}/repositories/{repo_id}", headers=HEADERS,
                               json={"name": "Stolen"})).status_code == 403
    assert (await client.post(f"{BASE}/repositories/{repo_id}/index", headers=HEADERS,
                              json={"access_token": "editor-owned-token"})).status_code == 403
    as_user("owner")
    assert (await client.get(f"{BASE}/repositories/{repo_id}")).json()["has_access_token"] is False
    as_user("viewer")
    proposal = await client.post(f"{BASE}/reviews/proposals", headers=HEADERS, json={
        "repository_id": repo_id, "title": "Review this patch", "description": "Permission check",
        "diff_text": "--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-x=1\n+x=2\n",
    })
    assert proposal.status_code == 201
    proposal_id = proposal.json()["proposal_id"]
    assert proposal.json()["created_by_user_id"] == ids["viewer"]
    assert (await client.post(f"{BASE}/reviews/proposals/{proposal_id}/approve",
                              headers=HEADERS, json={})).status_code == 403
    as_user("lead")
    approved = await client.post(f"{BASE}/reviews/proposals/{proposal_id}/approve",
                                 headers=HEADERS, json={"comments": "Reviewed"})
    assert approved.status_code == 200
    assert approved.json()["approved_by"] == "lead@example.org"
    assert approved.json()["decision_actor_id"] == ids["lead"]
    as_user("owner")
    assert (await client.delete(f"{BASE}/teams/repositories/{repo_id}/shares/{team_id}",
                                headers=HEADERS)).status_code == 204
    as_user("viewer")
    assert (await client.get(f"{BASE}/repositories/{repo_id}")).status_code == 404
    assert (await client.get(f"{BASE}/teams/{team_id}/audit")).status_code == 403
    as_user("lead")
    audit = await client.get(f"{BASE}/teams/{team_id}/audit")
    assert audit.status_code == 200
    actions = [event["action"] for event in audit.json()]
    assert "team_created" in actions
    assert "member_upserted" in actions
    assert "repository_shared" in actions
    assert "repository_unshared" in actions
    as_user("admin")
    assert (await client.post(f"{BASE}/auth/access/users/{ids['lead']}/role", headers=HEADERS,
                              json={"role": "developer"})).status_code == 200
    as_user("lead")
    assert (await client.get(f"{BASE}/teams/{team_id}/audit")).status_code == 403
    as_user("admin")
    assert (await client.get(f"{BASE}/repositories/{repo_id}")).status_code == 404
    assert (await client.get(f"{BASE}/teams")).json()[0]["id"] == team_id
    assert (await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                             json={"email": "admin@example.org", "role": "team_lead"})).status_code == 403
    assert (await client.post(f"{BASE}/auth/access/users/{ids['admin']}/active", headers=HEADERS,
                              json={"active": False})).status_code == 403
    assert (await client.post(f"{BASE}/auth/access/users/{ids['viewer']}/role", headers=HEADERS,
                              json={"role": "team_lead"})).status_code == 200
    as_user("viewer")
    assert (await client.get(f"{BASE}/auth/status")).json()["user"]["role"] == "team_lead"
    as_user("admin")
    assert (await client.post(f"{BASE}/auth/access/users/{ids['viewer']}/active", headers=HEADERS,
                              json={"active": False})).status_code == 200
    as_user("viewer")
    assert (await client.get(f"{BASE}/auth/status")).json()["user"] is None
    assert (await client.get(f"{BASE}/repositories")).status_code == 401
    assert (await client.post(f"{BASE}/auth/login", headers=HEADERS,
                              json={"email": "viewer@example.org", "password": "secure-test-password"})).status_code == 401
    as_user("admin")
    assert (await client.post(f"{BASE}/auth/access/users/{ids['viewer']}/active", headers=HEADERS,
                              json={"active": True})).status_code == 200


@pytest.mark.asyncio
async def test_organization_admin_and_invitation_lifecycle(open_auth_settings, client):
    async def register(email):
        client.cookies.clear()
        response = await client.post(f"{BASE}/auth/register", headers=HEADERS,
                                     json={"email": email, "password": "secure-test-password"})
        assert response.status_code == 200
        return client.cookies.get(SESSION_COOKIE)

    admin_cookie = await register("org-admin@example.org")
    organization = await client.post(f"{BASE}/teams/organizations", headers=HEADERS,
                                     json={"name": "Private Studio"})
    assert organization.status_code == 201
    team = await client.post(f"{BASE}/teams", headers=HEADERS,
                             json={"name": "Core", "organization_id": organization.json()["id"]})
    assert team.status_code == 201
    team_id = team.json()["id"]
    invited = await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                               json={"email": "guest@example.org"})
    assert invited.status_code == 200 and invited.json()["pending"]
    assert (await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                             json={"email": "guest@example.org"})).status_code == 429
    guest_cookie = await register("guest@example.org")
    invitation_id = (await client.get(f"{BASE}/teams/invitations")).json()[0]["id"]
    assert (await client.post(f"{BASE}/teams/invitations/{invitation_id}/accept", headers=HEADERS)).status_code == 200
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE, admin_cookie)
    assert (await client.get(f"{BASE}/teams/{team_id}/audit")).status_code == 200
    assert (await client.get(f"{BASE}/teams/organizations")).json()[0]["role"] == "admin"
    outsider_cookie = await register("outsider@example.org")
    assert (await client.get(f"{BASE}/teams/{team_id}/members")).status_code == 404
    assert (await client.post(f"{BASE}/teams", headers=HEADERS,
                              json={"name": "Intruder", "organization_id": organization.json()["id"]})).status_code == 403
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE, admin_cookie)
    pending = await client.put(f"{BASE}/teams/{team_id}/members", headers=HEADERS,
                               json={"email": "later@example.org"})
    assert pending.status_code == 200
    async with get_session_factory()() as session:
        invitation = await session.scalar(select(TeamInvitation).where(
            TeamInvitation.team_id == team_id, TeamInvitation.email == "later@example.org"))
        invitation.created_at = int(time.time()) - 8 * 86400
        await session.commit()
    later_cookie = await register("later@example.org")
    assert (await client.get(f"{BASE}/teams/invitations")).json() == []
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE, admin_cookie)
    members = (await client.get(f"{BASE}/teams/{team_id}/members")).json()
    assert all(item["email"] != "later@example.org" for item in members)
    assert (await client.delete(f"{BASE}/teams/{team_id}/members/invite:{invitation_id}",
                                headers=HEADERS)).status_code == 404
