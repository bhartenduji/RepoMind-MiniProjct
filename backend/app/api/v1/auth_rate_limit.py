"""Database-backed per-address login attempt limit shared by API workers."""

import time
import secrets

from fastapi import HTTPException
from sqlalchemy import case, delete
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.auth_models import AuthRateLimit

LOGIN_WINDOW_SECONDS = 15 * 60
MAX_FAILURES = 5
EMAIL_WINDOW_SECONDS = 60 * 60
MAX_EMAILS = 6
IP_LOGIN_WINDOW_SECONDS = 15 * 60
MAX_IP_LOGIN_FAILURES = 30
IP_EMAIL_WINDOW_SECONDS = 60 * 60
MAX_IP_EMAILS = 30
REGISTRATION_WINDOW_SECONDS = 60 * 60
MAX_REGISTRATIONS = 10
OAUTH_WINDOW_SECONDS = 60 * 60
MAX_OAUTH_CALLBACKS = 20


async def _check_limit(session: AsyncSession, key: str, window: int, maximum: int, message: str) -> None:
    row = await session.get(AuthRateLimit, key)
    now = int(time.time())
    if row and row.window_start > now - window and row.attempts >= maximum:
        raise HTTPException(
            429, message,
            headers={"Retry-After": str(max(1, row.window_start + window - now))},
        )


async def _record_attempt(session: AsyncSession, key: str, window: int) -> None:
    now = int(time.time())
    cutoff = now - window
    dialect = session.get_bind().dialect.name
    insert = pg_insert if dialect == "postgresql" else sqlite_insert
    statement = insert(AuthRateLimit).values(key=key, window_start=now, attempts=1)
    statement = statement.on_conflict_do_update(
        index_elements=[AuthRateLimit.key],
        set_={
            "window_start": case((AuthRateLimit.window_start <= cutoff, now), else_=AuthRateLimit.window_start),
            "attempts": case((AuthRateLimit.window_start <= cutoff, 1), else_=AuthRateLimit.attempts + 1),
        },
    )
    await session.execute(statement)
    if secrets.randbelow(100) == 0:
        await session.execute(delete(AuthRateLimit).where(AuthRateLimit.window_start < now - 24 * 60 * 60))
    await session.commit()


async def check_login_attempts(session: AsyncSession, key: str) -> None:
    await _check_limit(session, key, LOGIN_WINDOW_SECONDS, MAX_FAILURES,
                       "Too many password attempts. Try again in 15 minutes.")


async def record_failed_login(session: AsyncSession, key: str) -> None:
    await _record_attempt(session, key, LOGIN_WINDOW_SECONDS)


async def check_code_requests(session: AsyncSession, key: str) -> None:
    await _check_limit(session, key, EMAIL_WINDOW_SECONDS, MAX_EMAILS,
                       "Too many email code requests. Try again later.")


async def record_code_request(session: AsyncSession, key: str) -> None:
    await _record_attempt(session, key, EMAIL_WINDOW_SECONDS)


async def check_ip_login_attempts(session: AsyncSession, key: str) -> None:
    await _check_limit(session, key, IP_LOGIN_WINDOW_SECONDS, MAX_IP_LOGIN_FAILURES,
                       "Too many sign-in attempts from this network. Try again in 15 minutes.")


async def record_ip_failed_login(session: AsyncSession, key: str) -> None:
    await _record_attempt(session, key, IP_LOGIN_WINDOW_SECONDS)


async def check_ip_code_requests(session: AsyncSession, key: str) -> None:
    await _check_limit(session, key, IP_EMAIL_WINDOW_SECONDS, MAX_IP_EMAILS,
                       "Too many email code requests from this network. Try again later.")


async def record_ip_code_request(session: AsyncSession, key: str) -> None:
    await _record_attempt(session, key, IP_EMAIL_WINDOW_SECONDS)


async def check_registrations(session: AsyncSession, key: str) -> None:
    await _check_limit(session, key, REGISTRATION_WINDOW_SECONDS, MAX_REGISTRATIONS,
                       "Too many registrations from this network. Try again later.")


async def record_registration(session: AsyncSession, key: str) -> None:
    await _record_attempt(session, key, REGISTRATION_WINDOW_SECONDS)


async def check_oauth_callbacks(session: AsyncSession, key: str) -> None:
    await _check_limit(session, key, OAUTH_WINDOW_SECONDS, MAX_OAUTH_CALLBACKS,
                       "Too many OAuth sign-in attempts from this network. Try again later.")


async def record_oauth_callback(session: AsyncSession, key: str) -> None:
    await _record_attempt(session, key, OAUTH_WINDOW_SECONDS)


async def clear_login_attempts(session: AsyncSession, key: str) -> None:
    await session.execute(delete(AuthRateLimit).where(AuthRateLimit.key == key))
    await session.commit()
