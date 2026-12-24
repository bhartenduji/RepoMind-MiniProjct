"""Build safe, revision-aware provenance for intelligence responses."""

from datetime import timezone
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import JobModel, RepositoryModel
from app.schemas.common import StatusEnum
from app.schemas.intelligence import AnalysisProvenance


async def analysis_provenance(
    session: AsyncSession,
    *,
    engine: str,
    engine_version: str,
    source_scope: str,
    repository_id: str | None = None,
    source_locations: list[str] | None = None,
) -> AnalysisProvenance:
    repo = await session.get(RepositoryModel, repository_id) if repository_id else None
    completed_index = None
    if repo:
        completed_index = (await session.scalars(select(JobModel).where(
            JobModel.repository_id == repo.id,
            JobModel.job_type == "indexing",
            JobModel.status == StatusEnum.COMPLETED.value,
        ).order_by(JobModel.completed_at.desc()).limit(1))).first()
    locations = list(dict.fromkeys(path for path in (source_locations or []) if isinstance(path, str) and path))
    indexed_at = completed_index.completed_at if completed_index else None
    if indexed_at and indexed_at.tzinfo is None:
        # RepoMind persists UTC timestamps; SQLite returns them without tzinfo.
        indexed_at = indexed_at.replace(tzinfo=timezone.utc)
    return AnalysisProvenance(
        engine=engine,
        engine_version=engine_version,
        source_scope=source_scope,
        repository_id=repo.id if repo else None,
        indexed_commit=repo.last_indexed_commit if repo else None,
        index_status=repo.status if repo else None,
        index_job_id=completed_index.id if completed_index else None,
        indexed_at=indexed_at,
        source_locations=locations[:100],
    )
