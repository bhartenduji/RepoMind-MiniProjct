"""Sign-in, registration, and OAuth provider management for RepoMind."""

import asyncio
import base64
import hashlib
import hmac
import re
import secrets
import smtplib
import ssl
import time
import uuid
from email.message import EmailMessage
from pathlib import Path
from typing import Literal
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from itsdangerous import BadData, URLSafeTimedSerializer
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Environment, Settings, get_settings
from app.core.logging import get_logger
from app.db.auth_models import AuthSession, AuthUser, EmailChallenge, RoleDecision, TeamInvitation, TeamMember
from app.db.engine import get_session
from app.api.v1.auth_rate_limit import (
    check_code_requests, check_login_attempts, clear_login_attempts,
    record_code_request, record_failed_login, check_ip_login_attempts,
    record_ip_failed_login, check_ip_code_requests, record_ip_code_request,
    check_registrations, record_registration, check_oauth_callbacks,
    record_oauth_callback,
)

router = APIRouter(prefix="/auth", tags=["authentication"])
logger = get_logger("auth")
SESSION_COOKIE = "repomind_session"
FLOW_COOKIE = "repomind_oauth"
OAUTH_HEADERS = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
# Keep browser sessions bounded so a forgotten workstation is not left signed in all day.
SESSION_TTL = 2 * 60 * 60
OTP_TTL = 10 * 60
DUMMY_PASSWORD_HASH = "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="


class EmailInput(BaseModel):
    email: str = Field(max_length=254)


class VerifyInput(EmailInput):
    code: str = Field(pattern=r"^[0-9]{8}$")


class EmailRegisterInput(EmailInput):
    password: str = Field(min_length=8, max_length=128)
    code: str | None = Field(default=None, pattern=r"^[0-9]{8}$")
    name: str | None = Field(default=None, max_length=120)
    # New accounts can never self-assign elevated privileges.  Team Lead access
    # must be requested and approved by an existing workspace administrator.
    requested_role: Literal["developer", "team_lead"] = "developer"


class RoleRequestInput(BaseModel):
    requested_role: Literal["team_lead"]


class RoleDecisionInput(RoleRequestInput):
    approve: bool


class AccountRoleInput(BaseModel):
    role: Literal["developer", "team_lead", "admin"]


class AccountActiveInput(BaseModel):
    active: bool


class ProfileUpdateInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class EmailLoginInput(EmailInput):
    password: str = Field(min_length=1, max_length=128)


class EmailLoginVerifyInput(EmailLoginInput):
    code: str = Field(pattern=r"^[0-9]{8}$")


class ProviderConfigInput(BaseModel):
    google_client_id: str | None = Field(default=None, max_length=512)
    google_client_secret: str | None = Field(default=None, max_length=512)
    github_client_id: str | None = Field(default=None, max_length=512)
    github_client_secret: str | None = Field(default=None, max_length=512)


def _env_path() -> Path:
    return Path(__file__).resolve().parents[3] / ".env"


def _signature(settings: Settings, value: str) -> str:
    return hmac.new((settings.auth_secret or "").encode(), value.encode(), hashlib.sha256).hexdigest()


def _client_limit_key(settings: Settings, request: Request, purpose: str) -> str:
    # Only use the direct socket peer. Forwarded headers are user-controlled unless
    # the deployment explicitly terminates traffic in a trusted proxy.
    address = request.client.host if request.client else "unknown"
    return _signature(settings, f"{purpose}:{address}")


def _origin(settings: Settings) -> str:
    return settings.auth_origin.rstrip("/")


def _valid_origin(settings: Settings) -> bool:
    try:
        url = urlsplit(_origin(settings))
        port = url.port
    except ValueError:
        return False
    if port == 0:
        return False
    return (
        bool(url.hostname)
        and not any((url.path, url.query, url.fragment, url.username))
        and (url.scheme == "https" or (url.scheme == "http" and url.hostname in {"localhost", "127.0.0.1", "::1"}))
    )


def _is_local_origin(settings: Settings) -> bool:
    try:
        url = urlsplit(_origin(settings))
    except ValueError:
        return False
    return url.scheme == "http" and url.hostname in {"localhost", "127.0.0.1", "::1"}


def _providers(settings: Settings) -> dict[str, bool]:
    ready = len(settings.auth_secret or "") >= 32 and _valid_origin(settings)
    otp_ready = bool(ready and settings.smtp_host and settings.smtp_from)
    return {
        "google": bool(ready and settings.google_client_id and settings.google_client_secret),
        "github": bool(ready and settings.github_client_id and settings.github_client_secret),
        "email": bool(ready and (settings.environment != Environment.PRODUCTION or otp_ready)),
        "email_otp": otp_ready,
    }


def _allowed(settings: Settings, email: str, provider: str | None = None) -> bool:
    if provider == "github" and settings.auth_github_public:
        return True
    if settings.auth_open_registration and provider in (None, "email"):
        return True
    permitted = {value.strip().casefold() for value in settings.auth_allowed_emails.split(",") if value.strip()}
    return email.casefold() in permitted if permitted else not settings.auth_github_public


def _same_origin(request: Request, settings: Settings) -> None:
    if request.headers.get("origin") != _origin(settings):
        raise HTTPException(403, "This request must come from the configured RepoMind address.")


def _cookie(response: Response, settings: Settings, name: str, value: str, age: int) -> None:
    response.set_cookie(
        name,
        value,
        max_age=age,
        secure=_origin(settings).startswith("https://"),
        httponly=True,
        samesite="lax",
        path="/",
    )


def _hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"scrypt${base64.b64encode(salt).decode('ascii')}${base64.b64encode(digest).decode('ascii')}"


def _verify_password(password: str, stored_hash: str | None) -> bool:
    target = stored_hash or DUMMY_PASSWORD_HASH
    try:
        scheme, salt_b64, digest_b64 = target.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(digest_b64)
        candidate = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=len(expected))
        return bool(stored_hash) and hmac.compare_digest(candidate, expected)
    except Exception:
        return False


def _display_name_from_email(email: str) -> str:
    local = email.split("@", 1)[0]
    cleaned = re.sub(r"[._-]+", " ", local).strip()
    return cleaned.title() if cleaned else email


async def _find_user(session: AsyncSession, email: str) -> AuthUser | None:
    res = await session.execute(select(AuthUser).where(AuthUser.email == email))
    return res.scalar_one_or_none()


async def _upsert_user(
    session: AsyncSession,
    email: str,
    provider: str,
    name: str | None = None,
    avatar_url: str | None = None,
    password_hash: str | None = None,
    requested_role: str | None = None,
) -> AuthUser:
    now = int(time.time())
    user = await _find_user(session, email)
    if user:
        if not user.is_active:
            raise HTTPException(403, "This account has been disabled.")
        if password_hash:
            raise HTTPException(409, "This email is already registered. Use its existing sign-in method.")
        user.last_login_at = now
        if name and not user.name:
            user.name = name
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url
        await session.commit()
        return user
    user = AuthUser(
        id=str(uuid.uuid4()),
        email=email,
        name=name or _display_name_from_email(email),
        password_hash=password_hash,
        provider=provider,
        avatar_url=avatar_url,
        created_at=now,
        last_login_at=now,
        requested_role=requested_role,
    )
    session.add(user)
    await session.commit()
    invitations = (await session.scalars(select(TeamInvitation).where(
        TeamInvitation.email == email, TeamInvitation.accepted_at.is_(None)
    ))).all()
    if invitations:
        now = int(time.time())
        for invitation in invitations:
            session.add(TeamMember(id=str(uuid.uuid4()), team_id=invitation.team_id,
                                   user_id=user.id, role=invitation.role, joined_at=now))
            invitation.accepted_at = now
        await session.commit()
    return user


async def current_session(request: Request, session: AsyncSession) -> AuthSession | None:
    token = request.cookies.get(SESSION_COOKIE, "")
    if not token or len(token) > 100:
        return None
    identity = await session.get(AuthSession, hashlib.sha256(token.encode()).hexdigest())
    if identity and identity.expires > int(time.time()) and _allowed(get_settings(), identity.email, identity.provider):
        user = await _find_user(session, identity.email)
        if user and user.is_active:
            return identity
    return None


def _repository_ids_in_payload(value) -> set[str]:
    found: set[str] = set()
    if isinstance(value, dict):
        for key, item in value.items():
            if key in {"repository_id", "repo_id"} and isinstance(item, str) and item:
                found.add(item)
            else:
                found.update(_repository_ids_in_payload(item))
    elif isinstance(value, list):
        for item in value:
            found.update(_repository_ids_in_payload(item))
    return found


async def _repository_id_for_resource(
    session: AsyncSession, key: str, value: str
) -> str | None:
    from app.db.models import AnalysisModel, JobModel, WorkflowModel, WorkspaceResult

    models = {
        "analysis_id": AnalysisModel,
        "job_id": JobModel,
        "workflow_id": WorkflowModel,
        "proposal_id": WorkspaceResult,
        "run_id": WorkspaceResult,
        "review_id": WorkspaceResult,
    }
    record = await session.get(models[key], value)
    return getattr(record, "repository_id", None) if record else None


async def _require_owned_repository(
    session: AsyncSession, user_id: str, repository_id: str, minimum: str = "viewer"
) -> None:
    from app.api.v1.team_access import require_permission

    await require_permission(session, user_id, repository_id, minimum)


async def _enforce_repository_scope(
    request: Request, session: AsyncSession, user_id: str
) -> None:
    repository_ids: set[str] = set()
    direct_keys = {"repository_id", "repo_id"}
    resource_keys = {"analysis_id", "job_id", "workflow_id", "proposal_id", "run_id", "review_id"}

    for key, value in request.path_params.items():
        if not isinstance(value, str):
            continue
        if key in direct_keys:
            repository_ids.add(value)
        elif key == "project_id":
            if value != "default":
                repository_ids.add(value)
        elif key in resource_keys:
            repository_id = await _repository_id_for_resource(session, key, value)
            if not repository_id:
                raise HTTPException(404, "Repository or resource not found.")
            repository_ids.add(repository_id)

    for key in direct_keys:
        repository_ids.update(request.query_params.getlist(key))
    media_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if request.method not in {"GET", "HEAD", "OPTIONS"} and (
        media_type == "application/json" or media_type.endswith("+json")
    ):
        try:
            repository_ids.update(_repository_ids_in_payload(await request.json()))
        except (ValueError, UnicodeDecodeError):
            pass

    minimum = "viewer" if request.method in {"GET", "HEAD", "OPTIONS"} else "editor"
    if request.url.path.startswith(f"{get_settings().api_prefix}/repositories/") and request.method in {"PATCH", "DELETE"}:
        minimum = "owner"
    for repository_id in repository_ids:
        await _require_owned_repository(session, user_id, repository_id, minimum)


async def require_session(request: Request, session: AsyncSession = Depends(get_session)) -> None:
    settings = get_settings()
    if not settings.auth_required:
        return
    identity = await current_session(request, session)
    if not identity:
        raise HTTPException(401, "Sign in to access this workspace.")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        _same_origin(request, settings)

    user = await _find_user(session, identity.email)
    if not user or not user.is_active:
        raise HTTPException(401, "Sign in to access this workspace.")
    request.state.auth_user_id = user.id
    await _enforce_repository_scope(request, session, user.id)


async def _issue_session(
    response: Response,
    request: Request,
    session: AsyncSession,
    settings: Settings,
    email: str,
    provider: str,
) -> None:
    token = secrets.token_urlsafe(32)
    prior = await current_session(request, session)
    if prior:
        await session.delete(prior)
    await session.execute(delete(AuthSession).where(AuthSession.expires <= int(time.time())))
    session.add(
        AuthSession(
            token_hash=hashlib.sha256(token.encode()).hexdigest(),
            email=email,
            provider=provider,
            expires=int(time.time()) + SESSION_TTL,
        )
    )
    await session.commit()
    _cookie(response, settings, SESSION_COOKIE, token, SESSION_TTL)


def _user_payload(email: str, provider: str, user: AuthUser | None) -> dict:
    return {
        "email": email,
        "provider": provider,
        "name": user.name if user and user.name else _display_name_from_email(email),
        "avatar_url": user.avatar_url if user else None,
        "id": user.id if user else None,
        "role": _effective_role(user, get_settings()) if user else "developer",
        "requested_role": user.requested_role if user else None,
        "is_active": user.is_active if user else False,
    }


def _effective_role(user: AuthUser, settings: Settings) -> str:
    return "admin" if user.id == settings.auth_bootstrap_admin_id else user.role or "developer"


async def _access_user(request: Request, session: AsyncSession, *, admin: bool = False) -> AuthUser:
    settings = get_settings()
    if request.method != "GET":
        _same_origin(request, settings)
    identity = await current_session(request, session)
    user = await _find_user(session, identity.email) if identity else None
    if user is None:
        raise HTTPException(401, "Sign in to manage workspace access.")
    if admin and _effective_role(user, settings) != "admin":
        raise HTTPException(403, "Administrator access is required.")
    return user


@router.get("/profile")
async def get_profile(request: Request, session: AsyncSession = Depends(get_session)):
    user = await _access_user(request, session)
    identity = await current_session(request, session)
    return _user_payload(identity.email, identity.provider, user)


@router.patch("/profile")
async def update_profile(payload: ProfileUpdateInput, request: Request,
                         session: AsyncSession = Depends(get_session)):
    user = await _access_user(request, session)
    user.name = payload.name.strip()
    await session.commit()
    identity = await current_session(request, session)
    return _user_payload(identity.email, identity.provider, user)


@router.post("/access/request")
async def request_access(
    payload: RoleRequestInput, request: Request, session: AsyncSession = Depends(get_session),
):
    user = await _access_user(request, session)
    role = _effective_role(user, get_settings())
    if role == "admin" or role == payload.requested_role:
        raise HTTPException(409, "Your current role already includes this access.")
    user.requested_role = payload.requested_role
    await session.commit()
    return {"requested_role": user.requested_role}


@router.get("/access/requests")
async def list_access_requests(request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    await _access_user(request, session, admin=True)
    result = await session.scalars(
        select(AuthUser).where(AuthUser.requested_role.is_not(None)).order_by(AuthUser.created_at).limit(100)
    )
    response.headers["Cache-Control"] = "no-store"
    return [{"id": user.id, "email": user.email, "requested_role": user.requested_role} for user in result]


@router.get("/access/users")
async def list_access_users(request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    await _access_user(request, session, admin=True)
    users = (await session.scalars(select(AuthUser).order_by(AuthUser.created_at.desc()).limit(500))).all()
    response.headers["Cache-Control"] = "no-store"
    return [{"id": user.id, "email": user.email, "name": user.name,
             "role": _effective_role(user, get_settings()), "provider": user.provider,
             "created_at": user.created_at, "last_login_at": user.last_login_at,
             "is_active": user.is_active, "is_protected": user.id == get_settings().auth_bootstrap_admin_id}
            for user in users]


@router.get("/access/decisions")
async def list_access_decisions(request: Request, response: Response,
                                session: AsyncSession = Depends(get_session)):
    """Return recent role/account decisions to administrators only."""
    await _access_user(request, session, admin=True)
    response.headers["Cache-Control"] = "no-store"
    decisions = (await session.scalars(select(RoleDecision).order_by(
        RoleDecision.decided_at.desc(), RoleDecision.id.desc(),
    ).limit(100))).all()
    user_ids = {identifier for item in decisions for identifier in (item.actor_id, item.subject_id)}
    emails = {}
    if user_ids:
        rows = (await session.execute(select(AuthUser.id, AuthUser.email).where(
            AuthUser.id.in_(user_ids),
        ))).all()
        emails = {user_id: email for user_id, email in rows}
    return [{
        "id": item.id,
        "actor_id": item.actor_id,
        "actor_email": emails.get(item.actor_id),
        "subject_id": item.subject_id,
        "subject_email": emails.get(item.subject_id),
        "requested_role": item.requested_role,
        "decision": item.decision,
        "decided_at": item.decided_at,
    } for item in decisions]


@router.post("/access/users/{user_id}/role")
async def set_account_role(user_id: str, payload: AccountRoleInput, request: Request,
                           session: AsyncSession = Depends(get_session)):
    admin = await _access_user(request, session, admin=True)
    if user_id in {admin.id, get_settings().auth_bootstrap_admin_id}:
        raise HTTPException(403, "The bootstrap administrator or your own role cannot be changed here.")
    subject = await session.get(AuthUser, user_id)
    if not subject:
        raise HTTPException(404, "Account not found.")
    subject.role = payload.role
    subject.requested_role = None
    session.add(RoleDecision(id=str(uuid.uuid4()), actor_id=admin.id, subject_id=user_id,
                             requested_role=payload.role, decision="assigned",
                             decided_at=int(time.time())))
    await session.commit()
    return {"id": user_id, "role": payload.role}


@router.post("/access/users/{user_id}/active")
async def set_account_active(user_id: str, payload: AccountActiveInput, request: Request,
                             session: AsyncSession = Depends(get_session)):
    admin = await _access_user(request, session, admin=True)
    if user_id in {admin.id, get_settings().auth_bootstrap_admin_id}:
        raise HTTPException(403, "The bootstrap administrator or your own account cannot be disabled here.")
    subject = await session.get(AuthUser, user_id)
    if not subject:
        raise HTTPException(404, "Account not found.")
    subject.is_active = payload.active
    if not payload.active:
        await session.execute(delete(AuthSession).where(AuthSession.email == subject.email))
    session.add(RoleDecision(id=str(uuid.uuid4()), actor_id=admin.id, subject_id=user_id,
                             requested_role=subject.role, decision="enabled" if payload.active else "disabled",
                             decided_at=int(time.time())))
    await session.commit()
    return {"id": user_id, "is_active": payload.active}


@router.post("/access/requests/{user_id}")
async def decide_access(
    user_id: str, payload: RoleDecisionInput, request: Request,
    session: AsyncSession = Depends(get_session),
):
    admin = await _access_user(request, session, admin=True)
    if admin.id == user_id:
        raise HTTPException(403, "Another administrator must review your request.")
    values = {"requested_role": None}
    if payload.approve:
        values["role"] = payload.requested_role
    updated = await session.execute(
        update(AuthUser).where(
            AuthUser.id == user_id, AuthUser.requested_role == payload.requested_role,
        ).values(**values)
    )
    if updated.rowcount != 1:
        raise HTTPException(409, "This request changed or has already been reviewed.")
    session.add(RoleDecision(
        id=str(uuid.uuid4()),
        actor_id=admin.id,
        subject_id=user_id,
        requested_role=payload.requested_role,
        decision="approved" if payload.approve else "declined",
        decided_at=int(time.time()),
    ))
    await session.commit()
    return {"approved": payload.approve}


@router.get("/status")
async def status(request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    settings = get_settings()
    identity = await current_session(request, session)
    user = await _find_user(session, identity.email) if identity else None
    response.headers["Cache-Control"] = "no-store"
    return {
        "required": settings.auth_required,
        "providers": _providers(settings),
        "origin": _origin(settings) if _valid_origin(settings) else None,
        "user": _user_payload(identity.email, identity.provider, user) if identity else None,
    }


@router.post("/logout")
async def logout(request: Request, response: Response, session: AsyncSession = Depends(get_session)):
    _same_origin(request, get_settings())
    token = request.cookies.get(SESSION_COOKIE, "")
    if token and len(token) <= 100:
        await session.execute(delete(AuthSession).where(
            AuthSession.token_hash == hashlib.sha256(token.encode()).hexdigest()))
        await session.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(FLOW_COOKIE, path="/")
    response.headers["Cache-Control"] = "no-store"
    return {"signed_out": True}


def _callback(settings: Settings, provider: str) -> str:
    return f"{_origin(settings)}{settings.api_prefix}/auth/{provider}/callback"


def _mask_client_id(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 10:
        return f"{value[:2]}••••"
    return f"{value[:6]}••••{value[-4:]}"


@router.get("/providers/config")
async def get_providers_config(response: Response):
    settings = get_settings()
    providers = _providers(settings)
    response.headers["Cache-Control"] = "no-store"
    return {
        "origin": _origin(settings) if _valid_origin(settings) else None,
        "google": {
            "configured": providers["google"],
            "client_id_preview": _mask_client_id(settings.google_client_id),
            "callback_url": _callback(settings, "google") if _valid_origin(settings) else None,
        },
        "github": {
            "configured": providers["github"],
            "client_id_preview": _mask_client_id(settings.github_client_id),
            "callback_url": _callback(settings, "github") if _valid_origin(settings) else None,
        },
        "email": {"configured": providers["email"]},
        "email_otp": {"configured": providers["email_otp"]},
    }


def _clean_env_value(value: str | None, field: str) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if any(ch in stripped for ch in ("\r", "\n", "\x00")):
        raise HTTPException(422, f"{field} cannot contain newline characters.")
    return stripped


def _write_env_updates(env_file: Path, updates: dict[str, str]) -> None:
    lines = env_file.read_text(encoding="utf-8").splitlines() if env_file.exists() else []
    remaining = dict(updates)
    out: list[str] = []
    for line in lines:
        matched_key = None
        for key in remaining:
            if re.match(rf"^\s*{re.escape(key)}\s*=", line):
                matched_key = key
                break
        if matched_key is not None:
            out.append(f"{matched_key}={remaining.pop(matched_key)}")
        else:
            out.append(line)
    for key, val in remaining.items():
        out.append(f"{key}={val}")
    env_file.write_text("\n".join(out) + "\n", encoding="utf-8")


@router.post("/providers/configure")
async def configure_providers(
    payload: ProviderConfigInput,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    settings = get_settings()
    _same_origin(request, settings)
    if not _valid_origin(settings):
        raise HTTPException(400, "Configured AUTH_ORIGIN is invalid.")

    identity = await current_session(request, session)
    if settings.auth_github_public and not identity:
        raise HTTPException(403, "OAuth settings are managed by the workspace owner.")
    if identity or settings.auth_bootstrap_admin_id or not _is_local_origin(settings):
        await _access_user(request, session, admin=True)
    google_id = _clean_env_value(payload.google_client_id, "google_client_id")
    google_secret = _clean_env_value(payload.google_client_secret, "google_client_secret")
    github_id = _clean_env_value(payload.github_client_id, "github_client_id")
    github_secret = _clean_env_value(payload.github_client_secret, "github_client_secret")

    updates: dict[str, str] = {}
    if google_id is not None or google_secret is not None:
        if not google_id or not google_secret:
            raise HTTPException(422, "Provide both Google Client ID and Google Client Secret.")
        if (settings.google_client_id or not _is_local_origin(settings)) and not identity:
            raise HTTPException(401, "Sign in before modifying existing Google OAuth settings.")
        updates["GOOGLE_CLIENT_ID"] = google_id
        updates["GOOGLE_CLIENT_SECRET"] = google_secret

    if github_id is not None or github_secret is not None:
        if not github_id or not github_secret:
            raise HTTPException(422, "Provide both GitHub Client ID and GitHub Client Secret.")
        if (settings.github_client_id or not _is_local_origin(settings)) and not identity:
            raise HTTPException(401, "Sign in before modifying existing GitHub OAuth settings.")
        updates["GITHUB_CLIENT_ID"] = github_id
        updates["GITHUB_CLIENT_SECRET"] = github_secret

    if not updates:
        raise HTTPException(422, "Provide Google or GitHub OAuth credentials to save.")

    _write_env_updates(_env_path(), updates)
    updated = get_settings()
    providers = _providers(updated)
    response.headers["Cache-Control"] = "no-store"
    return {
        "saved": True,
        "providers": providers,
        "google": {
            "configured": providers["google"],
            "client_id_preview": _mask_client_id(updated.google_client_id),
            "callback_url": _callback(updated, "google"),
        },
        "github": {
            "configured": providers["github"],
            "client_id_preview": _mask_client_id(updated.github_client_id),
            "callback_url": _callback(updated, "github"),
        },
    }


@router.get("/{provider}/start")
async def oauth_start(provider: str):
    settings = get_settings()
    if provider not in ("google", "github") or not _providers(settings)[provider]:
        raise HTTPException(503, "This sign-in provider is not configured.")
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    google = provider == "google"
    url = "https://accounts.google.com/o/oauth2/v2/auth" if google else "https://github.com/login/oauth/authorize"
    params = {
        "client_id": settings.google_client_id if google else settings.github_client_id,
        "redirect_uri": _callback(settings, provider),
        "scope": "openid email profile" if google else "user:email",
        "response_type": "code",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    signer = URLSafeTimedSerializer(settings.auth_secret, salt="repomind.oauth")
    response = RedirectResponse(f"{url}?{urlencode(params)}", headers=OAUTH_HEADERS)
    _cookie(response, settings, FLOW_COOKIE, signer.dumps([provider, state, verifier]), OTP_TTL)
    return response


async def _verified_email(settings: Settings, provider: str, code: str, verifier: str) -> str:
    google = provider == "google"
    token_url = "https://oauth2.googleapis.com/token" if google else "https://github.com/login/oauth/access_token"
    async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
        token = await client.post(
            token_url,
            headers={"Accept": "application/json"},
            data={
                "client_id": settings.google_client_id if google else settings.github_client_id,
                "client_secret": settings.google_client_secret if google else settings.github_client_secret,
                "code": code,
                "redirect_uri": _callback(settings, provider),
                "code_verifier": verifier,
                **({"grant_type": "authorization_code"} if google else {}),
            },
        )
        token.raise_for_status()
        token_payload = token.json()
        access_token = token_payload.get("access_token")
        if not isinstance(access_token, str) or not access_token:
            reason = token_payload.get("error")
            known_errors = ("incorrect_client_credentials", "redirect_uri_mismatch",
                            "bad_verification_code", "invalid_grant", "invalid_request")
            logger.warning(
                "%s OAuth token exchange rejected: %s",
                provider,
                reason if reason in known_errors else "no access token returned",
            )
            return ""
        headers = {"Authorization": f"Bearer {access_token}"}
        if google:
            profile = await client.get("https://openidconnect.googleapis.com/v1/userinfo", headers=headers)
            profile.raise_for_status()
            user = profile.json()
            return user["email"] if user.get("email_verified") is True and user.get("sub") else ""
        profile = await client.get(
            "https://api.github.com/user/emails",
            headers={**headers, "Accept": "application/vnd.github+json"},
            params={"per_page": 100},
        )
        profile.raise_for_status()
        emails = profile.json()
        candidates = [
            (_allowed(settings, email), item.get("primary") is True, email)
            for item in emails
            if item.get("verified") is True
            and isinstance(email := item.get("email"), str)
            and _valid_email(email)
            and _allowed(settings, email, provider)
        ]
        # Prefer an existing allowlisted address to preserve the owner's workspace.
        email = max(candidates, key=lambda item: item[:2], default=(False, False, ""))[2]
        if not email:
            logger.warning("GitHub account has no verified email permitted by this workspace")
        return email


@router.get("/{provider}/callback")
async def oauth_callback(
    provider: str,
    request: Request,
    code: str = "",
    state: str = "",
    error: str = "",
    session: AsyncSession = Depends(get_session),
):
    settings = get_settings()
    response = RedirectResponse("/?auth=failed", status_code=303, headers=OAUTH_HEADERS)
    response.delete_cookie(FLOW_COOKIE, path="/")
    oauth_limit_key = _client_limit_key(settings, request, "oauth-callback")
    await check_oauth_callbacks(session, oauth_limit_key)
    await record_oauth_callback(session, oauth_limit_key)
    if provider not in ("google", "github") or not _providers(settings)[provider] or not state:
        return response
    try:
        signer = URLSafeTimedSerializer(settings.auth_secret, salt="repomind.oauth")
        saved_provider, expected, verifier = signer.loads(request.cookies.get(FLOW_COOKIE, ""), max_age=OTP_TTL)
        if saved_provider != provider or not hmac.compare_digest(expected, state):
            logger.warning("%s OAuth state did not match the initiated sign-in", provider)
            return response
        if error == "access_denied":
            response.headers["location"] = "/?auth=cancelled"
            return response
        if error or not code:
            return response
        email = (await _verified_email(settings, provider, code, verifier)).strip().casefold()
        if not _valid_email(email) or not _allowed(settings, email, provider):
            return response
        await _upsert_user(session, email=email, provider=provider)
        await _issue_session(response, request, session, settings, email, provider)
        response.headers["location"] = "/?auth=complete"
    except BadData:
        logger.warning("%s OAuth flow cookie was missing, invalid, or expired", provider)
    except HTTPException:
        logger.warning("%s OAuth account is disabled", provider)
    except httpx.HTTPStatusError as exc:
        logger.warning("%s OAuth provider returned HTTP %d", provider, exc.response.status_code)
    except (httpx.HTTPError, KeyError, ValueError, TypeError, AttributeError) as exc:
        logger.warning("%s OAuth callback failed: %s", provider, type(exc).__name__)
    return response


def _valid_email(email: str) -> bool:
    return len(email) <= 254 and bool(re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email))


@router.post("/register")
async def email_register(
    payload: EmailRegisterInput,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    settings = get_settings()
    _same_origin(request, settings)
    if not _providers(settings)["email"]:
        raise HTTPException(503, "Email authentication requires AUTH_SECRET (>= 32 chars) and valid AUTH_ORIGIN.")
    email = payload.email.strip().casefold()
    if not _valid_email(email):
        raise HTTPException(422, "Enter a valid personal or work email address.")
    if not _allowed(settings, email):
        raise HTTPException(403, "This email domain or address is not permitted on this workspace.")
    if settings.auth_required and settings.auth_allowed_emails.strip() and not settings.auth_open_registration:
        raise HTTPException(403, "Use GitHub, Google, or an email code to verify an allowlisted address.")

    if settings.auth_open_registration:
        registration_key = _client_limit_key(settings, request, "registration")
        await check_registrations(session, registration_key)
        if not _providers(settings)["email_otp"]:
            raise HTTPException(503, "Email verification must be configured before public registration.")
        if not payload.code:
            raise HTTPException(400, "Request an email code before creating an account.")
        challenge = await session.get(EmailChallenge, email)
        now = int(time.time())
        if (not challenge or challenge.expires <= now or challenge.attempts >= 5
                or not hmac.compare_digest(challenge.code_hash, _signature(settings, f"{email}:{payload.code}"))):
            if challenge and challenge.expires > now and challenge.attempts < 5:
                challenge.attempts += 1
                await session.commit()
            raise HTTPException(400, "Invalid or expired code. Request a new code and try again.")
        await session.delete(challenge)

    clean_name = (payload.name or "").strip()[:120] or _display_name_from_email(email)
    user = await _upsert_user(
        session,
        email=email,
        provider="email",
        name=clean_name,
        password_hash=_hash_password(payload.password),
        requested_role=payload.requested_role if payload.requested_role != "developer" else None,
    )
    if settings.auth_open_registration:
        await record_registration(session, registration_key)
    await _issue_session(response, request, session, settings, email, "email")
    return {"user": _user_payload(email, "email", user)}


@router.post("/login")
async def email_login(
    payload: EmailLoginInput,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    settings = get_settings()
    _same_origin(request, settings)
    if not _providers(settings)["email"]:
        raise HTTPException(503, "Email authentication requires AUTH_SECRET (>= 32 chars) and valid AUTH_ORIGIN.")
    email = payload.email.strip().casefold()
    if not _valid_email(email):
        raise HTTPException(422, "Enter a valid personal or work email address.")

    limit_key = _signature(settings, f"password-login:{email}")
    ip_limit_key = _client_limit_key(settings, request, "password-login")
    await check_login_attempts(session, limit_key)
    await check_ip_login_attempts(session, ip_limit_key)
    user = await _find_user(session, email)
    valid_pw = _verify_password(payload.password, user.password_hash if user else None)
    if not user or not valid_pw or not _allowed(settings, email) or not user.is_active:
        await record_failed_login(session, limit_key)
        await record_ip_failed_login(session, ip_limit_key)
        if user and not user.password_hash and valid_pw is False:
            raise HTTPException(
                401,
                "This account has no password. Use the original sign-in method.",
            )
        raise HTTPException(401, "Invalid email or password.")

    if settings.environment == Environment.PRODUCTION or settings.auth_open_registration:
        if not _providers(settings)["email_otp"]:
            raise HTTPException(503, "Email OTP must be configured before password sign-in.")
        await _start_email_challenge(settings, session, email)
        return {"code_required": True}
    user.last_login_at = int(time.time())
    await session.commit()
    await _issue_session(response, request, session, settings, email, "email")
    await clear_login_attempts(session, limit_key)
    await clear_login_attempts(session, ip_limit_key)
    return {"user": _user_payload(email, "email", user)}


@router.post("/login/verify")
async def email_login_verify(
    payload: EmailLoginVerifyInput,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    settings = get_settings()
    _same_origin(request, settings)
    if not _providers(settings)["email_otp"]:
        raise HTTPException(503, "Email OTP sign-in is not configured.")
    email = payload.email.strip().casefold()
    if not _valid_email(email):
        raise HTTPException(422, "Enter a valid email address.")
    limit_key = _signature(settings, f"password-login:{email}")
    ip_limit_key = _client_limit_key(settings, request, "password-login")
    await check_login_attempts(session, limit_key)
    await check_ip_login_attempts(session, ip_limit_key)
    user = await _find_user(session, email)
    if not user or not _verify_password(payload.password, user.password_hash) or not user.is_active or not _allowed(settings, email):
        await record_failed_login(session, limit_key)
        await record_ip_failed_login(session, ip_limit_key)
        raise HTTPException(401, "Invalid email or password.")
    now = int(time.time())
    consumed = await session.execute(delete(EmailChallenge).where(
        EmailChallenge.email == email,
        EmailChallenge.expires > now,
        EmailChallenge.attempts < 5,
        EmailChallenge.code_hash == _signature(settings, f"{email}:{payload.code}"),
    ))
    if consumed.rowcount != 1:
        await session.execute(update(EmailChallenge).where(
            EmailChallenge.email == email,
            EmailChallenge.expires > now,
            EmailChallenge.attempts < 5,
        ).values(attempts=EmailChallenge.attempts + 1))
        await session.commit()
        raise HTTPException(400, "Invalid or expired code. Request a new code and try again.")
    user.last_login_at = now
    await session.commit()
    await _issue_session(response, request, session, settings, email, "email")
    await clear_login_attempts(session, limit_key)
    await clear_login_attempts(session, ip_limit_key)
    return {"user": _user_payload(email, "email", user)}


def _send_code(settings: Settings, address: str, code: str) -> None:
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = address
    message["Subject"] = "Your RepoMind sign-in code"
    message.set_content(f"Your RepoMind sign-in code is {code}. It expires in 10 minutes.")
    context = ssl.create_default_context()
    mailer = (
        smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=8, context=context)
        if settings.smtp_port == 465
        else smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=8)
    )
    with mailer as server:
        if settings.smtp_port != 465:
            server.starttls(context=context)
        if settings.smtp_user:
            server.login(settings.smtp_user, settings.smtp_password or "")
        server.send_message(message)


@router.post("/email/start")
async def email_start(payload: EmailInput, request: Request, session: AsyncSession = Depends(get_session)):
    settings = get_settings()
    _same_origin(request, settings)
    if not _providers(settings)["email_otp"]:
        raise HTTPException(503, "Email OTP sign-in is not configured.")
    email = payload.email.strip().casefold()
    if not _valid_email(email):
        raise HTTPException(422, "Enter a valid email address.")
    if not _allowed(settings, email):
        return {"accepted": True}
    ip_limit_key = _client_limit_key(settings, request, "email-code")
    await check_ip_code_requests(session, ip_limit_key)
    await _start_email_challenge(settings, session, email)
    await record_ip_code_request(session, ip_limit_key)
    return {"accepted": True}


async def _start_email_challenge(settings: Settings, session: AsyncSession, email: str) -> None:
    now = int(time.time())
    existing = await session.get(EmailChallenge, email)
    if existing and existing.sent_at > now - 60:
        return
    limit_key = _signature(settings, f"email-code:{email}")
    await check_code_requests(session, limit_key)
    code = f"{secrets.randbelow(100_000_000):08d}"
    values = {
        "code_hash": _signature(settings, f"{email}:{code}"),
        "expires": now + OTP_TTL,
        "sent_at": now,
        "attempts": 0,
    }
    if existing:
        changed = await session.execute(
            update(EmailChallenge)
            .where(EmailChallenge.email == email, EmailChallenge.sent_at <= now - 60)
            .values(**values)
        )
        if not changed.rowcount:
            return
    else:
        session.add(EmailChallenge(email=email, **values))
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        return
    await record_code_request(session, limit_key)
    try:
        await asyncio.to_thread(_send_code, settings, email, code)
    except (OSError, smtplib.SMTPException):
        await session.execute(
            delete(EmailChallenge).where(
                EmailChallenge.email == email, EmailChallenge.code_hash == values["code_hash"]
            )
        )
        await session.commit()
        raise HTTPException(503, "The email service could not send a sign-in code.")


@router.post("/email/verify")
async def email_verify(
    payload: VerifyInput,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
):
    settings = get_settings()
    _same_origin(request, settings)
    if not _providers(settings)["email_otp"]:
        raise HTTPException(503, "Email OTP sign-in is not configured.")
    email = payload.email.strip().casefold()
    active = (
        EmailChallenge.email == email,
        EmailChallenge.expires > int(time.time()),
        EmailChallenge.attempts < 5,
    )
    if _valid_email(email) and _allowed(settings, email):
        existing_user = await _find_user(session, email)
        if existing_user and existing_user.password_hash:
            raise HTTPException(409, "This account uses a password. Sign in with password and email code.")
        consumed = await session.execute(
            delete(EmailChallenge).where(
                *active, EmailChallenge.code_hash == _signature(settings, f"{email}:{payload.code}")
            )
        )
        if consumed.rowcount == 1:
            user = await _upsert_user(session, email=email, provider="email")
            await _issue_session(response, request, session, settings, email, "email")
            return {"user": _user_payload(email, "email", user)}
        await session.execute(
            update(EmailChallenge).where(*active).values(attempts=EmailChallenge.attempts + 1)
        )
        await session.commit()
    raise HTTPException(400, "Invalid or expired code. Request a new code and try again.")
