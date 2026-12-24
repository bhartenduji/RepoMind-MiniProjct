import base64
import hashlib
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from app.api.v1 import auth

PREFIX = "/api/v1"
ORIGIN = {"Origin": "http://localhost:5173"}


@pytest.fixture
def auth_settings(monkeypatch):
    settings = {
        "AUTH_REQUIRED": "true",
        "AUTH_ORIGIN": ORIGIN["Origin"],
        "AUTH_SECRET": "sign-in-test-secret-with-more-than-32-characters",
        "AUTH_ALLOWED_EMAILS": "personal@example.com,work@example.org",
        "GOOGLE_CLIENT_ID": "test-google",
        "GOOGLE_CLIENT_SECRET": "test-secret",
        "GITHUB_CLIENT_ID": "test-github",
        "GITHUB_CLIENT_SECRET": "test-secret",
        "SMTP_HOST": "smtp.example.org",
        "SMTP_FROM": "repomind@example.org",
    }
    for field, value in settings.items():
        monkeypatch.setenv(field, value)


@pytest.fixture
def open_auth_settings(monkeypatch):
    settings = {
        "AUTH_REQUIRED": "true",
        "AUTH_ORIGIN": ORIGIN["Origin"],
        "AUTH_SECRET": "sign-in-test-secret-with-more-than-32-characters",
        "AUTH_ALLOWED_EMAILS": "",
        "GOOGLE_CLIENT_ID": "",
        "GOOGLE_CLIENT_SECRET": "",
        "GITHUB_CLIENT_ID": "",
        "GITHUB_CLIENT_SECRET": "",
    }
    for field, value in settings.items():
        monkeypatch.setenv(field, value)


@pytest.mark.asyncio
async def test_public_registration_requires_verified_email_code(open_auth_settings, client, monkeypatch):
    monkeypatch.setenv("AUTH_OPEN_REGISTRATION", "true")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.org")
    monkeypatch.setenv("SMTP_FROM", "RepoMind <no-reply@example.org>")
    sent = {}
    monkeypatch.setattr(auth, "_send_code", lambda settings, email, code: sent.setdefault(email, code))
    email = "new-developer@example.net"
    payload = {"email": email, "password": "verified-password-123"}
    register = f"{PREFIX}/auth/register"
    assert (await client.post(register, headers=ORIGIN, json=payload)).status_code == 400
    assert (await client.post(f"{PREFIX}/auth/email/start", headers=ORIGIN, json={"email": email})).status_code == 200
    assert (await client.post(register, headers=ORIGIN, json={**payload, "code": "00000000"})).status_code == 400
    good = await client.post(register, headers=ORIGIN, json={**payload, "code": sent[email]})
    assert good.status_code == 200
    assert good.json()["user"]["role"] == "developer"
    assert (await client.post(register, headers=ORIGIN, json={**payload, "code": sent[email]})).status_code != 200


@pytest.mark.asyncio
async def test_email_sign_in_and_server_side_logout(auth_settings, client, monkeypatch):
    sent = {}
    monkeypatch.setattr(auth, "_send_code", lambda settings, email, code: sent.setdefault(email, code))
    email = "personal@example.com"
    payload = {"email": email}
    start = f"{PREFIX}/auth/email/start"
    verify = f"{PREFIX}/auth/email/verify"
    repos = f"{PREFIX}/repositories"
    assert (await client.get(repos, follow_redirects=True)).status_code == 401
    assert (await client.post(start, json=payload)).status_code == 403
    assert (await client.post(start, headers=ORIGIN, json={"email": "unknown@example.com"})).status_code == 200
    assert sent == {}
    assert (await client.post(start, headers=ORIGIN, json=payload)).status_code == 200
    wrong_code = f"{(int(sent[email]) + 1) % 100_000_000:08d}"
    assert (await client.post(verify, headers=ORIGIN, json={**payload, "code": wrong_code})).status_code == 400
    response = await client.post(verify, headers=ORIGIN, json={**payload, "code": sent[email]})
    assert response.status_code == 200
    assert "HttpOnly" in response.headers["set-cookie"]
    assert response.json()["user"]["email"] == email
    assert response.json()["user"]["provider"] == "email"
    token = client.cookies.get(auth.SESSION_COOKIE)
    assert (await client.get(repos, follow_redirects=True)).status_code == 200
    assert (await client.post(verify, headers=ORIGIN, json={**payload, "code": sent[email]})).status_code == 400
    assert (await client.post(f"{PREFIX}/auth/logout", headers=ORIGIN)).status_code == 200
    client.cookies.set(auth.SESSION_COOKIE, token)
    assert (await client.get(repos, follow_redirects=True)).status_code == 401


@pytest.mark.asyncio
async def test_production_password_login_requires_fresh_email_code(auth_settings, client, monkeypatch):
    monkeypatch.setenv('ENVIRONMENT', 'production')
    monkeypatch.setenv('AUTH_ALLOWED_EMAILS', '')
    sent = {}
    monkeypatch.setattr(auth, '_send_code', lambda settings, email, code: sent.__setitem__(email, code))
    email = 'person@example.org'
    password = 'strong-password-123'
    register = await client.post(f'{PREFIX}/auth/register', headers=ORIGIN,
                                 json={'email': email, 'password': password})
    assert register.status_code == 200
    assert (await client.post(f'{PREFIX}/auth/logout', headers=ORIGIN)).status_code == 200

    login = f'{PREFIX}/auth/login'
    verify = f'{PREFIX}/auth/login/verify'
    wrong = await client.post(login, headers=ORIGIN, json={'email': email, 'password': 'wrong'})
    assert wrong.status_code == 401
    assert sent == {}
    pending = await client.post(login, headers=ORIGIN, json={'email': email, 'password': password})
    assert pending.status_code == 200 and pending.json() == {'code_required': True}
    assert client.cookies.get(auth.SESSION_COOKIE) is None
    assert (await client.get(f'{PREFIX}/repositories')).status_code == 401
    code = sent[email]
    assert (await client.post(verify, headers=ORIGIN,
                              json={'email': email, 'password': password, 'code': '00000000'})).status_code == 400
    assert (await client.post(verify, headers=ORIGIN,
                              json={'email': email, 'password': 'wrong', 'code': code})).status_code == 401
    completed = await client.post(verify, headers=ORIGIN,
                                  json={'email': email, 'password': password, 'code': code})
    assert completed.status_code == 200
    assert completed.json()['user']['email'] == email
    assert (await client.get(f'{PREFIX}/repositories')).status_code == 200
    assert (await client.post(verify, headers=ORIGIN,
                              json={'email': email, 'password': password, 'code': code})).status_code == 400
    assert (await client.post(f'{PREFIX}/auth/email/verify', headers=ORIGIN,
                              json={'email': email, 'code': code})).status_code == 409


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["google", "github"])
async def test_oauth_provider_state_and_session(auth_settings, client, monkeypatch, provider):
    exchanges = []

    async def verified_email(settings, actual_provider, code, verifier):
        exchanges.append((actual_provider, code, verifier))
        return "work@example.org"

    monkeypatch.setattr(auth, "_verified_email", verified_email)
    start = f"{PREFIX}/auth/{provider}/start"
    callback = f"{PREFIX}/auth/{provider}/callback"
    initial = await client.get(start)
    query = parse_qs(urlsplit(initial.headers["location"]).query)
    assert initial.is_redirect
    assert query["code_challenge_method"] == ["S256"]
    assert query["redirect_uri"] == [f"{ORIGIN['Origin']}{callback}"]
    rejected = await client.get(callback, params={"state": "wrong", "code": "provider-code"})
    assert rejected.headers["location"] == "/?auth=failed"
    assert not exchanges
    initial = await client.get(start)
    state = parse_qs(urlsplit(initial.headers["location"]).query)["state"][0]
    response = await client.get(callback, params={"state": state, "code": "provider-code"})
    assert response.headers["location"] == "/?auth=complete"
    assert exchanges[0][:2] == (provider, "provider-code")
    assert len(exchanges[0][2]) >= 43
    status = await client.get(f"{PREFIX}/auth/status")
    assert status.json()["user"]["email"] == "work@example.org"
    assert status.json()["user"]["provider"] == provider


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("public", "outside_verified", "allowlisted_verified", "expected_email"),
    [
        (False, True, True, "work@example.org"),
        (False, True, False, None),
        (True, True, True, "work@example.org"),
        (True, True, False, "outside@example.net"),
        (True, False, False, None),
    ],
)
async def test_github_oauth_exchanges_code_and_checks_verified_allowlist(
    auth_settings, client, monkeypatch, public, outside_verified, allowlisted_verified, expected_email,
):
    monkeypatch.setenv("AUTH_GITHUB_PUBLIC", str(public))
    responses = []
    start = await client.get(f"{PREFIX}/auth/github/start")
    assert start.is_redirect
    assert start.headers["cache-control"] == "no-store"
    assert urlsplit(start.headers["location"]).netloc == "github.com"
    query = parse_qs(urlsplit(start.headers["location"]).query)
    assert query["scope"] == ["user:email"]
    assert query["code_challenge_method"] == ["S256"]

    def github(request):
        responses.append(request.url.path)
        if request.url.path == "/login/oauth/access_token":
            assert request.method == "POST" and request.url.host == "github.com"
            body = parse_qs(request.content.decode())
            assert body["code"] == ["test-code"]
            assert body["redirect_uri"] == query["redirect_uri"]
            verifier = body["code_verifier"][0]
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
            assert query["code_challenge"] == [challenge.decode().rstrip("=")]
            return httpx.Response(200, json={"access_token": "github-test-token"})
        assert request.url.host == "api.github.com"
        assert request.headers["Authorization"] == "Bearer github-test-token"
        return httpx.Response(200, json=[
            {"email": "outside@example.net", "primary": True, "verified": outside_verified},
            {"email": "Work@Example.org", "primary": False, "verified": allowlisted_verified},
        ])

    make_client = httpx.AsyncClient
    monkeypatch.setattr(
        auth.httpx, "AsyncClient",
        lambda **kwargs: make_client(transport=httpx.MockTransport(github), **kwargs),
    )
    callback = await client.get(
        f"{PREFIX}/auth/github/callback",
        params={"state": query["state"][0], "code": "test-code"},
    )
    assert callback.headers["location"] == ("/?auth=complete" if expected_email else "/?auth=failed")
    assert responses == ["/login/oauth/access_token", "/user/emails"]
    status = (await client.get(f"{PREFIX}/auth/status")).json()
    if expected_email:
        assert status["user"]["email"] == expected_email
        assert status["user"]["provider"] == "github"
        assert "github-test-token" not in callback.headers["set-cookie"]
        assert (await client.get(f"{PREFIX}/repositories")).status_code == 200
        await client.post(f"{PREFIX}/auth/logout", headers=ORIGIN)
        if not public:
            monkeypatch.setenv("AUTH_REQUIRED", "false")
            password = await client.post(
                f"{PREFIX}/auth/register", headers=ORIGIN,
                json={"email": expected_email, "password": "password-not-linked"},
            )
            assert password.status_code == 409
    else:
        assert status["user"] is None


@pytest.mark.asyncio
async def test_public_github_keeps_workspace_isolation(auth_settings, client, monkeypatch, tmp_path):
    monkeypatch.setenv("AUTH_GITHUB_PUBLIC", "true")
    repos = f"{PREFIX}/repositories"
    assert (await client.get(repos)).status_code == 401

    async def verified_email(settings, provider, code, verifier):
        return code

    monkeypatch.setattr(auth, "_verified_email", verified_email)

    async def sign_in(provider, email):
        start = await client.get(f"{PREFIX}/auth/{provider}/start")
        state = parse_qs(urlsplit(start.headers["location"]).query)["state"][0]
        return await client.get(f"{PREFIX}/auth/{provider}/callback", params={"state": state, "code": email})

    assert (await sign_in("github", "work@example.org")).headers["location"] == "/?auth=complete"
    existing = await client.post(repos, headers=ORIGIN, json={
        "name": "Owner's repository", "source": "git_url", "url": "https://github.com/org/project",
    })
    assert existing.status_code == 201
    repo_id = existing.json()["id"]

    assert (await sign_in("google", "visitor@example.net")).headers["location"] == "/?auth=failed"
    assert (await sign_in("github", "visitor@example.net")).headers["location"] == "/?auth=complete"
    assert (await client.get(repos)).json()["repositories"] == []
    assert (await client.get(f"{repos}/{repo_id}")).status_code == 404
    assert (await client.post(f"{repos}/{repo_id}/index", headers=ORIGIN)).status_code == 404

    local = await client.post(repos, headers=ORIGIN, json={
        "name": "Local checkout", "source": "local", "path": str(tmp_path),
    })
    assert local.status_code == 422
    manual_path = await client.post(repos, headers=ORIGIN, json={
        "name": "GitHub checkout", "source": "git_url", "url": "https://github.com/org/visitor", "path": str(tmp_path),
    })
    assert manual_path.status_code == 422
    visitor = await client.post(repos, headers=ORIGIN, json={
        "name": "Visitor's repository", "source": "git_url", "url": "https://github.com/org/visitor",
    })
    assert visitor.status_code == 201
    assert (await client.patch(f"{repos}/{visitor.json()['id']}", headers=ORIGIN, json={"path": str(tmp_path)})).status_code == 422
    assert (await client.patch(f"{repos}/{visitor.json()['id']}", headers=ORIGIN, json={"url": "https://example.net/repo"})).status_code == 422

    config_change = await client.post(f"{PREFIX}/auth/providers/configure", headers=ORIGIN, json={
        "github_client_id": "replacement", "github_client_secret": "replacement-secret",
    })
    assert config_change.status_code == 403


@pytest.mark.asyncio
async def test_github_oauth_callback_can_be_cancelled(auth_settings, client):
    start = await client.get(f"{PREFIX}/auth/github/start")
    state = parse_qs(urlsplit(start.headers["location"]).query)["state"][0]
    response = await client.get(
        f"{PREFIX}/auth/github/callback", params={"state": state, "error": "access_denied"},
    )
    assert response.headers["location"] == "/?auth=cancelled"
    assert client.cookies.get(auth.FLOW_COOKIE) is None
    assert client.cookies.get(auth.SESSION_COOKIE) is None
    registration = await client.post(
        f"{PREFIX}/auth/register", headers=ORIGIN,
        json={"email": "work@example.org", "password": "password-not-verified"},
    )
    assert registration.status_code == 403


@pytest.mark.asyncio
async def test_email_password_register_and_login_personal_and_work(open_auth_settings, client):
    repos = f"{PREFIX}/repositories"
    register = f"{PREFIX}/auth/register"
    login = f"{PREFIX}/auth/login"

    # Personal email works
    res = await client.post(
        register,
        headers=ORIGIN,
        json={"email": "alex.dev@gmail.com", "password": "strongpassword123", "name": "Alex Dev"},
    )
    assert res.status_code == 200
    assert res.json()["user"]["email"] == "alex.dev@gmail.com"
    assert res.json()["user"]["name"] == "Alex Dev"
    assert "HttpOnly" in res.headers["set-cookie"]
    assert (await client.get(repos, follow_redirects=True)).status_code == 200

    # Duplicate email rejected
    dup = await client.post(
        register,
        headers=ORIGIN,
        json={"email": "alex.dev@gmail.com", "password": "anotherpassword99"},
    )
    assert dup.status_code == 409

    # Work email also works with empty AUTH_ALLOWED_EMAILS even when AUTH_REQUIRED=true
    await client.post(f"{PREFIX}/auth/logout", headers=ORIGIN)
    work = await client.post(
        register,
        headers=ORIGIN,
        json={"email": "lead@acme-corp.io", "password": "workpassword456"},
    )
    assert work.status_code == 200
    assert work.json()["user"]["email"] == "lead@acme-corp.io"
    assert work.json()["user"]["name"] == "Lead"

    # Logout and login with wrong vs correct password
    await client.post(f"{PREFIX}/auth/logout", headers=ORIGIN)
    assert (await client.get(repos, follow_redirects=True)).status_code == 401
    bad = await client.post(login, headers=ORIGIN, json={"email": "lead@acme-corp.io", "password": "wrong"})
    assert bad.status_code == 401
    ok = await client.post(login, headers=ORIGIN, json={"email": "lead@acme-corp.io", "password": "workpassword456"})
    assert ok.status_code == 200
    assert (await client.get(repos, follow_redirects=True)).status_code == 200


@pytest.mark.asyncio
async def test_registration_roles_require_admin_approval(open_auth_settings, client, monkeypatch):
    registration = f"{PREFIX}/auth/register"
    requests = f"{PREFIX}/auth/access/requests"
    visitor = await client.post(registration, headers=ORIGIN, json={
        "email": "visitor@example.com", "password": "visitor-password", "requested_role": "team_lead",
    })
    assert visitor.status_code == 200
    account = visitor.json()["user"]
    assert account["role"] == "developer"
    assert account["requested_role"] == "team_lead"
    decision = f"{requests}/{account['id']}"
    approval = {"requested_role": "team_lead", "approve": True}
    assert (await client.get(requests)).status_code == 403
    assert (await client.post(decision, headers=ORIGIN, json=approval)).status_code == 403
    await client.post(f"{PREFIX}/auth/logout", headers=ORIGIN)

    owner = await client.post(registration, headers=ORIGIN, json={
        "email": "owner@example.com", "password": "owner-password",
    })
    assert owner.status_code == 200
    monkeypatch.setenv("AUTH_BOOTSTRAP_ADMIN_ID", owner.json()["user"]["id"])
    assert (await client.get(requests)).json()[0]["id"] == account["id"]
    assert (await client.post(decision, headers={"Origin": "https://other.example"}, json=approval)).status_code == 403
    assert (await client.post(decision, headers=ORIGIN, json=approval)).status_code == 200
    assert (await client.post(decision, headers=ORIGIN, json=approval)).status_code == 409
    history_response = await client.get(f"{PREFIX}/auth/access/decisions")
    assert history_response.status_code == 200
    assert history_response.headers["cache-control"] == "no-store"
    history = history_response.json()
    assert len(history) == 1
    assert history[0]["decision"] == "approved"
    assert history[0]["requested_role"] == "team_lead"
    assert history[0]["actor_email"] == "owner@example.com"
    assert history[0]["subject_email"] == "visitor@example.com"
    await client.post(f"{PREFIX}/auth/logout", headers=ORIGIN)
    login = await client.post(f"{PREFIX}/auth/login", headers=ORIGIN, json={
        "email": "visitor@example.com", "password": "visitor-password",
    })
    assert login.json()["user"]["role"] == "team_lead"
    assert (await client.get(requests)).status_code == 403
    assert (await client.get(f"{PREFIX}/auth/access/decisions")).status_code == 403


@pytest.mark.asyncio
async def test_configure_oauth_providers_and_auth_guard(open_auth_settings, client, tmp_path, monkeypatch):
    env_file = tmp_path / ".env"
    env_file.write_text("AUTH_SECRET=sign-in-test-secret-with-more-than-32-characters\n", encoding="utf-8")
    monkeypatch.setattr(auth, "_env_path", lambda: env_file)

    # Unconfigured provider can be configured once on local origin
    res = await client.post(
        f"{PREFIX}/auth/providers/configure",
        headers=ORIGIN,
        json={"google_client_id": "new-google-id", "google_client_secret": "new-google-secret"},
    )
    assert res.status_code == 200
    assert "GOOGLE_CLIENT_ID=new-google-id" in env_file.read_text(encoding="utf-8")

    # Once configured, unauthenticated callers cannot overwrite Google creds without signing in
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "new-google-id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "new-google-secret")
    blocked = await client.post(
        f"{PREFIX}/auth/providers/configure",
        headers=ORIGIN,
        json={"google_client_id": "hijack-id", "google_client_secret": "hijack-secret"},
    )
    assert blocked.status_code == 401
