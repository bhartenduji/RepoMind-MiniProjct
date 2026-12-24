import asyncio
import time
from weakref import WeakKeyDictionary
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

# Coalesce readiness checks during short request bursts. Docker runner and Neo4j
# probes are more expensive than the database liveness query, so keep their
# results for only two seconds and preserve a fresh response timestamp per call.
_SERVICE_STATUS_CACHE_SECONDS = 2.0
_service_status_cache: tuple[ServiceStatus, ServiceStatus, ServiceStatus] | None = None
_service_status_cache_key: tuple[str, bool, str, str] | None = None
_service_status_checked_at = 0.0
_service_status_locks: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = WeakKeyDictionary()


def _status_lock() -> asyncio.Lock:
    loop = asyncio.get_running_loop()
    lock = _service_status_locks.get(loop)
    if lock is None:
        lock = asyncio.Lock()
        _service_status_locks[loop] = lock
    return lock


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


async def service_status_snapshot(settings: Settings) -> tuple[ServiceStatus, ServiceStatus, ServiceStatus]:
    """Return short-lived shared Neo4j, sandbox, and FAISS readiness results."""
    global _service_status_cache, _service_status_cache_key, _service_status_checked_at
    key = (settings.neo4j_uri or "", settings.docker_sandbox_enabled,
           settings.sandbox_runner_socket or "", settings.sandbox_health_socket or "")
    now = time.monotonic()
    if (_service_status_cache is not None and _service_status_cache_key == key
            and now - _service_status_checked_at < _SERVICE_STATUS_CACHE_SECONDS):
        return _service_status_cache

    async with _status_lock():
        now = time.monotonic()
        if (_service_status_cache is not None and _service_status_cache_key == key
                and now - _service_status_checked_at < _SERVICE_STATUS_CACHE_SECONDS):
            return _service_status_cache
        statuses = await gather(
            check_neo4j(settings), check_sandbox(settings), check_faiss(),
        )
        _service_status_cache = (statuses[0], statuses[1], statuses[2])
        _service_status_cache_key = key
        _service_status_checked_at = time.monotonic()
        return _service_status_cache


@router.get("/health", response_model=HealthResponse)
async def health_check(session: AsyncSession = Depends(get_session)):
    settings = get_settings()
    db_status, services = await gather(check_database(session), service_status_snapshot(settings))
    neo4j_status, docker_status, faiss_status = services
    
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
    
    models, (neo4j_status, sandbox_status, faiss_status) = await gather(
        get_model_capabilities(), service_status_snapshot(settings),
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
