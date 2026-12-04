"""Executable contracts for the RepoMind authentication router."""
import asyncio
import hmac
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

sys.path.insert(0, str(Path.cwd() / "backend"))
from app.api.v1 import auth
from app.db.engine import Base
from app.db import models


ORIGIN = "https://workspace.example"
ACCOUNT = {"email": "ada.lovelace@example.org", "password": "demo-password-732"}
ROUTE = "/auth"


@pytest.fixture
def settings(monkeypatch):
    config = auth.Settings(_env_file=None, auth_secret="x" * 40, auth_origin=ORIGIN,
                           auth_required=True, auth_allowed_emails="", auth_github_public=False,
                           github_client_id="demo-github", github_client_secret="fixture-secret",
                           smtp_host="mail.example.org", smtp_from="sender@example.org")
    monkeypatch.setattr(auth, "get_settings", lambda: config)
    return config


@pytest.fixture
def client(settings, tmp_path):
    engine = create_async_engine("sqlite+aiosqlite:///" + str(tmp_path / "auth.db"), poolclass=NullPool)
    factory = async_sessionmaker(engine, expire_on_commit=False)

    async def create():
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    async def session():
        async with factory() as db:
            yield db

    asyncio.run(create())
    app = FastAPI()
    app.include_router(auth.router)
    app.dependency_overrides[auth.get_session] = session

    @app.get("/private", dependencies=[Depends(auth.require_session)])
    def private(request: Request):
        return {"id": request.state.auth_user_id}

    with TestClient(app, base_url=ORIGIN, headers={"Origin": ORIGIN}, follow_redirects=False) as http:
        yield http
    asyncio.run(engine.dispose())


def register(client):
    result = client.post(ROUTE + "/register", json=ACCOUNT)
    assert result.status_code == 200, result.text
    return result


def github(monkeypatch):
    def provider(request):
        if request.url.path == "/login/oauth/access_token":
            assert "code_verifier=" in request.content.decode()
            return httpx.Response(200, json={"access_token": "fixture-token"})
        assert request.url.path == "/user/emails"
        assert request.headers["authorization"] == "Bearer fixture-token"
        return httpx.Response(200, json=[
            {"email": "unverified@example.org", "primary": True, "verified": False},
            {"email": ACCOUNT["email"], "primary": False, "verified": True}])
    factory = httpx.AsyncClient
    monkeypatch.setattr(auth.httpx, "AsyncClient", lambda **kw: factory(transport=httpx.MockTransport(provider), **kw))


def test_env_path_edge_cases():
    assert auth._env_path() == Path.cwd() / "backend" / ".env"


def test_signature_edge_cases(settings):
    expected = hmac.digest(b"x" * 40, b"login-code", "sha256").hex()
    assert auth._signature(settings, "login-code") == expected


def test_origin_edge_cases(settings):
    settings.auth_origin = ORIGIN + "/"
    assert auth._origin(settings) == ORIGIN


def test_valid_origin_edge_cases(settings):
    assert auth._valid_origin(settings)
    settings.auth_origin = "http://workspace.example"
    assert not auth._valid_origin(settings)


def test_is_local_origin_edge_cases(settings):
    assert not auth._is_local_origin(settings)
    settings.auth_origin = "http://localhost:5173"
    assert auth._is_local_origin(settings)


def test_providers_edge_cases(settings):
    assert auth._providers(settings)["github"]
    settings.github_client_secret = None
    assert not auth._providers(settings)["github"]


def test_allowed_edge_cases(settings):
    settings.auth_allowed_emails = "owner@example.org"
    settings.auth_github_public = True
    assert auth._allowed(settings, ACCOUNT["email"], "github")
    assert not auth._allowed(settings, ACCOUNT["email"], "email")


def test_same_origin_edge_cases(client):
    res = client.post("/auth/logout", headers={"Origin": "https://another.example"})
    assert res.status_code == 403


def test_cookie_edge_cases(settings):
    response = Response()
    auth._cookie(response, settings, "example", "fixture", 60)
    assert all(flag in response.headers["set-cookie"].lower() for flag in ("httponly", "secure", "samesite=lax", "max-age=60"))


def test_hash_password_edge_cases():
    first = auth._hash_password(ACCOUNT["password"])
    assert first != auth._hash_password(ACCOUNT["password"])
    assert auth._verify_password(ACCOUNT["password"], first)


def test_verify_password_edge_cases():
    assert not auth._verify_password("wrong", auth._hash_password(ACCOUNT["password"]))
    assert not auth._verify_password("wrong", None)


def test_display_name_from_email_edge_cases():
    assert auth._display_name_from_email(ACCOUNT["email"]) == "Ada Lovelace"


def test_find_user_edge_cases(client):
    assert client.post("/auth/login", json=ACCOUNT).status_code == 401
    register(client)
    assert client.post("/auth/login", json=ACCOUNT).json()["user"]["email"] == ACCOUNT["email"]


def test_upsert_user_edge_cases(client):
    register(client)
    assert client.post("/auth/register", json=ACCOUNT).status_code == 409


def test_current_session_edge_cases(client):
    assert client.get("/auth/status").json()["user"] is None
    register(client)
    assert client.get("/auth/status").json()["user"]["email"] == ACCOUNT["email"]


def test_repository_ids_in_payload_edge_cases():
    assert auth._repository_ids_in_payload({"items": [{"repo_id": "a"}, {"repository_id": "b"}]}) == {"a", "b"}


def test_repository_id_for_resource_edge_cases():
    db = AsyncMock()
    db.get.return_value = SimpleNamespace(repository_id="repo-a")
    assert asyncio.run(auth._repository_id_for_resource(db, "workflow_id", "wf")) == "repo-a"
    db.get.assert_awaited_once_with(models.WorkflowModel, "wf")


def test_require_owned_repository_edge_cases():
    db = AsyncMock()
    db.get.return_value = SimpleNamespace(owner_user_id="ada", status="indexed")
    asyncio.run(auth._require_owned_repository(db, "ada", "repo"))
    with pytest.raises(HTTPException) as exc:
        asyncio.run(auth._require_owned_repository(db, "other", "repo"))
    assert exc.value.status_code == 404


def test_enforce_repository_scope_edge_cases(client):
    register(client)
    assert client.get("/private?repository_id=missing").status_code == 404


def test_require_session_edge_cases(client):
    assert client.get("/private").status_code == 401
    register(client)
    assert client.get("/private").json()["id"]


def test_issue_session_edge_cases(client):
    register(client)
    old = client.cookies.get(auth.SESSION_COOKIE)
    assert client.post("/auth/login", json=ACCOUNT).status_code == 200
    assert client.cookies.get(auth.SESSION_COOKIE) != old
    assert client.get("/private", headers={"Cookie": f"{auth.SESSION_COOKIE}={old}"}).status_code == 401


def test_user_payload_edge_cases():
    assert auth._user_payload(ACCOUNT["email"], "github", None) == {
        "email": ACCOUNT["email"], "provider": "github", "name": "Ada Lovelace", "avatar_url": None}


def test_status_edge_cases(client):
    reply = client.get("/auth/status")
    assert reply.headers["cache-control"] == "no-store"
    assert reply.json()["required"] and reply.json()["user"] is None


def test_logout_edge_cases(client):
    register(client)
    token = client.cookies.get(auth.SESSION_COOKIE)
    assert client.post("/auth/logout").json() == {"signed_out": True}
    assert client.cookies.get(auth.SESSION_COOKIE) is None
    assert client.get("/private", headers={"Cookie": f"{auth.SESSION_COOKIE}={token}"}).status_code == 401


def test_callback_edge_cases(settings):
    assert auth._callback(settings, "github") == ORIGIN + "/api/v1/auth/github/callback"


def test_mask_client_id_edge_cases():
    assert auth._mask_client_id(None) is None
    assert auth._mask_client_id("abcdefghijklmnop") == "abcdef••••mnop"


def test_get_providers_config_edge_cases(client):
    reply = client.get("/auth/providers/config")
    assert reply.json()["github"]["configured"]
    assert "fixture-secret" not in reply.text


def test_clean_env_value_edge_cases():
    assert auth._clean_env_value(" demo ", "id") == "demo"
    with pytest.raises(HTTPException) as exc:
        auth._clean_env_value("demo\nsecond", "id")
    assert exc.value.status_code == 422


def test_write_env_updates_edge_cases(tmp_path):
    file = tmp_path / ".env"
    file.write_text("OTHER=keep\nGITHUB_CLIENT_ID=old\n")
    auth._write_env_updates(file, {"GITHUB_CLIENT_ID": "fixture"})
    assert file.read_text().splitlines() == ["OTHER=keep", "GITHUB_CLIENT_ID=fixture"]


def test_configure_providers_edge_cases(client, settings):
    settings.auth_github_public = True
    reply = client.post("/auth/providers/configure", json={"github_client_id": "test"})
    assert reply.status_code == 403


def test_oauth_start_edge_cases(client):
    reply = client.get("/auth/github/start")
    target = urlsplit(reply.headers["location"])
    query = parse_qs(target.query)
    assert target.hostname == "github.com" and query["code_challenge_method"] == ["S256"]
    assert query["state"][0] and query["code_challenge"][0] and client.cookies.get(auth.FLOW_COOKIE)


def test_verified_email_edge_cases(settings, monkeypatch):
    github(monkeypatch)
    assert asyncio.run(auth._verified_email(settings, "github", "demo", "verifier")) == ACCOUNT["email"]


def test_oauth_callback_edge_cases(client, monkeypatch):
    github(monkeypatch)
    start = client.get("/auth/github/start")
    state = parse_qs(urlsplit(start.headers["location"]).query)["state"][0]
    reply = client.get("/auth/github/callback", params={"state": state, "code": "fixture-code"})
    assert reply.status_code == 303 and reply.headers["location"] == "/?auth=complete"
    assert client.get("/auth/status").json()["user"]["provider"] == "github"
    assert not client.cookies.get(auth.FLOW_COOKIE)


def test_valid_email_edge_cases():
    assert auth._valid_email(ACCOUNT["email"])
    assert not auth._valid_email("missing-at")


def test_email_register_edge_cases(client):
    reply = register(client)
    assert reply.json()["user"]["name"] == "Ada Lovelace"
    assert reply.json()["user"]["provider"] == "email"


def test_email_login_edge_cases(client):
    register(client)
    client.post("/auth/logout")
    assert client.post("/auth/login", json={**ACCOUNT, "password": "incorrect"}).status_code == 401
    assert client.post("/auth/login", json=ACCOUNT).status_code == 200
    assert client.get("/private").status_code == 200


def test_send_code_edge_cases(settings, monkeypatch):
    smtp = MagicMock()
    settings.smtp_port = 587
    monkeypatch.setattr(auth.smtplib, "SMTP", smtp)
    auth._send_code(settings, ACCOUNT["email"], "12345678")
    server = smtp.return_value.__enter__.return_value
    server.starttls.assert_called_once()
    message = server.send_message.call_args.args[0]
    assert message["To"] == ACCOUNT["email"] and "12345678" in message.get_content()


def test_email_start_edge_cases(client, monkeypatch):
    sender = MagicMock()
    monkeypatch.setattr(auth, "_send_code", sender)
    for _ in range(2):
        assert client.post("/auth/email/start", json={"email": ACCOUNT["email"]}).json() == {"accepted": True}
    sender.assert_called_once()
    assert len(sender.call_args.args[2]) == 8


def test_email_verify_edge_cases(client, monkeypatch):
    sender = MagicMock()
    monkeypatch.setattr(auth, "_send_code", sender)
    client.post("/auth/email/start", json={"email": ACCOUNT["email"]})
    payload = {"email": ACCOUNT["email"], "code": sender.call_args.args[2]}
    assert client.post("/auth/email/verify", json=payload).json()["user"]["email"] == ACCOUNT["email"]
    assert client.post("/auth/email/verify", json=payload).status_code == 400
