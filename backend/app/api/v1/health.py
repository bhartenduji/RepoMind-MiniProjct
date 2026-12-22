from asyncio import gather, to_thread
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import datetime, timezone

from app.core.config import get_settings, Settings
from app.schemas.common import (
    HealthResponse, CapabilitiesResponse, ServiceStatus,
)
from app.db.engine import get_session
from app.knowledge.graph.neo4j_store import Neo4jGraphStore
from app.knowledge.service import get_knowledge_service
from app.sandbox.docker_sandbox import check_docker_engine
from app.models.readiness import get_model_capabilities
from app.models.llm import get_llm_configuration

router = APIRouter(tags=["health"])


async def check_database(session: AsyncSession) -> ServiceStatus:
    try:
        from sqlalchemy import text
        await session.execute(text("SELECT 1"))
        return ServiceStatus.AVAILABLE
    except Exception:
        return ServiceStatus.UNAVAILABLE


async def check_neo4j(settings: Settings) -> ServiceStatus:
    if not settings.neo4j_uri:
        return ServiceStatus.NOT_CONFIGURED
    try:
        store = await get_knowledge_service().get_graph_store()
        if isinstance(store, Neo4jGraphStore):
            await store.check_connectivity()
            return ServiceStatus.AVAILABLE
    except Exception:
        pass
    return ServiceStatus.UNAVAILABLE


async def check_sandbox(settings: Settings) -> ServiceStatus:
    if not settings.docker_sandbox_enabled:
        return ServiceStatus.NOT_CONFIGURED
    engine = await to_thread(check_docker_engine)
    return ServiceStatus.AVAILABLE if engine.running else ServiceStatus.UNAVAILABLE


async def check_faiss() -> ServiceStatus:
    try:
        from app.knowledge.vector.faiss_store import HAVE_FAISS
        return ServiceStatus.AVAILABLE if HAVE_FAISS else ServiceStatus.DEGRADED
    except Exception:
        return ServiceStatus.UNAVAILABLE


@router.get("/health", response_model=HealthResponse)
async def health_check(session: AsyncSession = Depends(get_session)):
    settings = get_settings()
    db_status, neo4j_status, docker_status, faiss_status = await gather(
        check_database(session),
        check_neo4j(settings),
        check_sandbox(settings),
        check_faiss(),
    )
    
    overall = "healthy"
    if db_status == ServiceStatus.UNAVAILABLE:
        overall = "unhealthy"
    elif ServiceStatus.UNAVAILABLE in (neo4j_status, docker_status):
        overall = "degraded"
    
    return HealthResponse(
        status=overall,
        version=settings.app_version,
        environment=settings.environment.value,
        timestamp=datetime.now(timezone.utc),
        services={
            "database": db_status,
            "neo4j": neo4j_status,
            "docker_sandbox": docker_status,
            "faiss": faiss_status,
        }
    )


@router.get("/capabilities", response_model=CapabilitiesResponse)
async def get_capabilities():
    settings = get_settings()
    llm = get_llm_configuration(settings)
    
    models, neo4j_status, sandbox_status, faiss_status = await gather(
        get_model_capabilities(), check_neo4j(settings), check_sandbox(settings), check_faiss()
    )
    
    agents = [
        "repository_explorer",
        "architecture_analyst",
        "bug_analyst",
        "test_generator",
        "code_reviewer",
        "documentation_agent",
        "change_planner",
    ]
    
    services = {
        "neo4j": neo4j_status,
        "llm": ServiceStatus.AVAILABLE if llm else ServiceStatus.NOT_CONFIGURED,
        "github": ServiceStatus.AVAILABLE if settings.github_token else ServiceStatus.NOT_CONFIGURED,
        "docker_sandbox": sandbox_status,
        "faiss": faiss_status,
    }
    
    return CapabilitiesResponse(
        models=models,
        agents=agents,
        services=services,
        llm_configuration={"provider": llm.provider, "model": llm.model} if llm else None,
        supported_languages=["python", "java", "javascript", "typescript"]
    )
