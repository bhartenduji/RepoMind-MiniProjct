from typing import Any, Optional
from fastapi import HTTPException


class RepoMindError(Exception):
    def __init__(self, message: str, details: Optional[dict[str, Any]] = None):
        self.message = message
        self.details = details or {}
        super().__init__(message)


class NotFoundError(RepoMindError):
    pass


class ValidationError(RepoMindError):
    pass


class IngestionError(RepoMindError):
    pass


class ModelError(RepoMindError):
    pass


class SandboxError(RepoMindError):
    pass


class AuthorizationError(RepoMindError):
    pass


class ServiceUnavailableError(RepoMindError):
    pass


def to_http_exception(error: RepoMindError, status_code: int = 500) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"error": error.__class__.__name__, "message": error.message, "details": error.details}
    )
