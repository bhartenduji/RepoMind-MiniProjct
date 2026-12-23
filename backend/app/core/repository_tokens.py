"""Encryption for stored repository access tokens.

The dedicated key may be rotated by re-encrypting rows before removing the old
key. Existing deployments use AUTH_SECRET until a dedicated key is configured.
"""

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.types import Text, TypeDecorator

from app.core.config import get_settings


PREFIX = "rmenc:v1:"


def _cipher_for(secret: str | None) -> Fernet:
    if not secret or len(secret) < 32:
        raise RuntimeError("Repository token storage requires REPOSITORY_TOKEN_SECRET or AUTH_SECRET (32+ characters).")
    key = base64.urlsafe_b64encode(hashlib.sha256(
        b"repomind/repository-token/v1\0" + secret.encode("utf-8")
    ).digest())
    return Fernet(key)


def _cipher() -> Fernet:
    settings = get_settings()
    return _cipher_for(settings.repository_token_secret or settings.auth_secret)


def encrypt_token(value: str | None) -> str | None:
    if not value:
        return value
    return PREFIX + _cipher().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt_token(value: str | None) -> str | None:
    if not value or not value.startswith(PREFIX):
        return value  # Legacy plaintext is migrated during database startup.
    try:
        return _cipher().decrypt(value[len(PREFIX):].encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        previous = get_settings().repository_token_previous_secret
        if previous:
            try:
                return _cipher_for(previous).decrypt(value[len(PREFIX):].encode("ascii")).decode("utf-8")
            except InvalidToken:
                pass
        raise RuntimeError("Repository token could not be decrypted; restore the original token secret.") from exc


def needs_reencryption(value: str) -> bool:
    if not value.startswith(PREFIX):
        return True
    try:
        _cipher().decrypt(value[len(PREFIX):].encode("ascii"))
        return False
    except InvalidToken:
        decrypt_token(value)  # Validate against the configured previous key.
        return True


class EncryptedRepositoryToken(TypeDecorator):
    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return encrypt_token(value)

    def process_result_value(self, value, dialect):
        return decrypt_token(value)
