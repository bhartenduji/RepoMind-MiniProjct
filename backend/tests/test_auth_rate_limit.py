import time

import pytest
from sqlalchemy import select, update

from app.api.v1 import auth
from app.db.auth_models import AuthRateLimit, EmailChallenge
from app.db.engine import get_session_factory


@pytest.mark.asyncio
async def test_failed_password_attempts_are_limited_and_expire(client, monkeypatch):
    for name, value in {
        'AUTH_REQUIRED': 'true', 'AUTH_ORIGIN': 'http://localhost:5173',
        'AUTH_SECRET': 'rate-limit-test-secret-over-thirty-two-characters',
        'AUTH_ALLOWED_EMAILS': '', 'AUTH_OPEN_REGISTRATION': 'false',
    }.items():
        monkeypatch.setenv(name, value)
    headers = {'Origin': 'http://localhost:5173'}
    email = 'person@example.org'
    password = 'correct-password-123'
    registered = await client.post('/api/v1/auth/register', headers=headers,
                                   json={'email': email, 'password': password})
    assert registered.status_code == 200
    assert (await client.post('/api/v1/auth/logout', headers=headers)).status_code == 200
    for _ in range(5):
        wrong = await client.post('/api/v1/auth/login', headers=headers,
                                  json={'email': email, 'password': 'wrong'})
        assert wrong.status_code == 401
    locked = await client.post('/api/v1/auth/login', headers=headers,
                               json={'email': email, 'password': password})
    assert locked.status_code == 429
    assert int(locked.headers['retry-after']) > 0
    assert client.cookies.get('repomind_session') is None

    factory = get_session_factory()
    async with factory() as session:
        rows = (await session.scalars(select(AuthRateLimit))).all()
        assert len(rows) == 2
        row = next(item for item in rows if email not in item.key)
        assert row.attempts == 5
        await session.execute(update(AuthRateLimit).values(window_start=int(time.time()) - 901))
        await session.commit()

    allowed = await client.post('/api/v1/auth/login', headers=headers,
                                json={'email': email, 'password': password})
    assert allowed.status_code == 200
    async with factory() as session:
        assert (await session.scalars(select(AuthRateLimit))).all() == []


@pytest.mark.asyncio
async def test_email_code_sends_are_bounded_per_address(client, monkeypatch):
    for name, value in {
        'AUTH_REQUIRED': 'true', 'AUTH_ORIGIN': 'http://localhost:5173',
        'AUTH_SECRET': 'rate-limit-test-secret-over-thirty-two-characters',
        'AUTH_ALLOWED_EMAILS': '', 'SMTP_HOST': 'smtp.example.org',
        'SMTP_FROM': 'RepoMind <no-reply@example.org>',
    }.items():
        monkeypatch.setenv(name, value)
    sent = []
    monkeypatch.setattr(auth, '_send_code', lambda settings, email, code: sent.append(code))
    email = 'person@example.org'
    route = '/api/v1/auth/email/start'
    headers = {'Origin': 'http://localhost:5173'}
    factory = get_session_factory()
    for _ in range(6):
        response = await client.post(route, headers=headers, json={'email': email})
        assert response.status_code == 200
        async with factory() as session:
            await session.execute(update(EmailChallenge).where(EmailChallenge.email == email)
                                  .values(sent_at=int(time.time()) - 61))
            await session.commit()
    assert len(sent) == 6
    limited = await client.post(route, headers=headers, json={'email': email})
    assert limited.status_code == 429
    assert int(limited.headers['retry-after']) > 0
    assert len(sent) == 6


@pytest.mark.asyncio
async def test_password_failures_are_also_bounded_across_addresses(client, monkeypatch):
    for name, value in {
        'AUTH_REQUIRED': 'true', 'AUTH_ORIGIN': 'http://localhost:5173',
        'AUTH_SECRET': 'rate-limit-test-secret-over-thirty-two-characters',
        'AUTH_ALLOWED_EMAILS': '', 'AUTH_OPEN_REGISTRATION': 'false',
    }.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(auth, '_verify_password', lambda password, stored: False)
    headers = {'Origin': 'http://localhost:5173'}
    for index in range(30):
        response = await client.post('/api/v1/auth/login', headers=headers, json={
            'email': f'user-{index}@example.org', 'password': 'wrong-password',
        })
        assert response.status_code == 401
    blocked = await client.post('/api/v1/auth/login', headers=headers, json={
        'email': 'another@example.org', 'password': 'wrong-password',
    })
    assert blocked.status_code == 429
    assert int(blocked.headers['retry-after']) > 0
