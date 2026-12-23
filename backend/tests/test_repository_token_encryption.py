"""Stored private-repository credentials stay encrypted and migrate safely."""

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.repository_tokens import PREFIX, decrypt_token, encrypt_token
from app.db.engine import migrate_repository_tokens


def test_token_cipher_roundtrip_and_wrong_key(monkeypatch):
    monkeypatch.setenv("REPOSITORY_TOKEN_SECRET", "first-test-secret-with-more-than-32-chars")
    stored = encrypt_token("ghp_private-test-token")
    assert stored.startswith(PREFIX)
    assert "ghp_private-test-token" not in stored
    assert decrypt_token(stored) == "ghp_private-test-token"
    monkeypatch.setenv("REPOSITORY_TOKEN_SECRET", "second-test-secret-with-more-than-32-chars")
    with pytest.raises(RuntimeError, match="could not be decrypted"):
        decrypt_token(stored)


@pytest.mark.asyncio
async def test_legacy_plaintext_migration_is_repeatable(monkeypatch):
    monkeypatch.setenv("REPOSITORY_TOKEN_SECRET", "migration-test-secret-with-more-than-32-chars")
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    try:
        async with engine.begin() as conn:
            await conn.execute(text("CREATE TABLE repositories (id TEXT, access_token TEXT)"))
            await conn.execute(text("INSERT INTO repositories VALUES ('one', 'ghp_old-token')"))
            await migrate_repository_tokens(conn)
            first = (await conn.execute(text("SELECT access_token FROM repositories"))).scalar_one()
            assert first.startswith(PREFIX)
            assert decrypt_token(first) == "ghp_old-token"
            await migrate_repository_tokens(conn)
            second = (await conn.execute(text("SELECT access_token FROM repositories"))).scalar_one()
            assert second == first
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_rotation_reencrypts_with_current_key(monkeypatch):
    old = "old-repository-token-key-with-more-than-32-characters"
    new = "new-repository-token-key-with-more-than-32-characters"
    monkeypatch.setenv("REPOSITORY_TOKEN_SECRET", old)
    stored = encrypt_token("ghp_rotation-test")
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    try:
        async with engine.begin() as conn:
            await conn.execute(text("CREATE TABLE repositories (id TEXT, access_token TEXT)"))
            await conn.execute(text("INSERT INTO repositories VALUES ('one', :token)"), {"token": stored})
            monkeypatch.setenv("REPOSITORY_TOKEN_SECRET", new)
            monkeypatch.setenv("REPOSITORY_TOKEN_PREVIOUS_SECRET", old)
            await migrate_repository_tokens(conn)
            rotated = (await conn.execute(text("SELECT access_token FROM repositories"))).scalar_one()
            assert rotated != stored
            monkeypatch.delenv("REPOSITORY_TOKEN_PREVIOUS_SECRET")
            assert decrypt_token(rotated) == "ghp_rotation-test"
    finally:
        await engine.dispose()
