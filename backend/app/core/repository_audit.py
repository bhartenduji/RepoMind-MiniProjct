"""Small, actor-stamped repository events without request or source content."""

import time
import uuid

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.auth_models import RepositoryAuditEvent


def record_repository_event(
    session: AsyncSession,
    request: Request,
    repository_id: str,
    action: str,
    detail: str | None = None,
) -> None:
    actor_id = getattr(request.state, "auth_user_id", None)
    if not actor_id:
        return
    session.add(RepositoryAuditEvent(
        id=str(uuid.uuid4()), repository_id=repository_id, actor_id=actor_id,
        action=action, detail=detail, occurred_at=int(time.time()),
    ))
