"""A dedicated, public-code, read-only repository for first-run exploration."""

from pathlib import Path

from app.db.engine import get_session_factory
from app.db.models import RepositoryModel
from app.ingestion.pipeline import IngestionPipeline

DEMO_REPOSITORY_ID = "00000000-0000-4000-8000-000000000001"
DEMO_REPOSITORY_PATH = Path(__file__).resolve().parent.parent / "demo_repo"


async def ensure_demo_repository() -> None:
    if not DEMO_REPOSITORY_PATH.is_dir():
        raise RuntimeError("The bundled Atlas Notes demo repository is missing")
    async with get_session_factory()() as session:
        repo = await session.get(RepositoryModel, DEMO_REPOSITORY_ID)
        if repo is None:
            repo = RepositoryModel(
                id=DEMO_REPOSITORY_ID,
                name="Atlas Notes (Demo)",
                source="local",
                path=str(DEMO_REPOSITORY_PATH),
                branch="main",
                description="Read-only sample repository. Explore its files, architecture, and report before connecting your own code.",
                owner_user_id=None,
                status="registered",
            )
            session.add(repo)
            await session.commit()
        elif repo.path != str(DEMO_REPOSITORY_PATH):
            repo.path = str(DEMO_REPOSITORY_PATH)
            await session.commit()
        if repo.status != "indexed":
            await IngestionPipeline(DEMO_REPOSITORY_ID, session).run()
