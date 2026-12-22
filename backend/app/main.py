import asyncio
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from datetime import datetime, timezone

from app.core.config import get_settings
from app.core.logging import setup_logging, get_logger
from app.core.errors import RepoMindError
from app.db.engine import init_db, close_db
from app.api.v1 import auth, health, repositories, intelligence, analysis, workflows, verification, reviews, reports, team_access
from app.knowledge.service import get_knowledge_service

logger = get_logger("main")


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging()
    logger.info("Starting RepoMind...")
    await init_db()
    if get_settings().demo_repository_enabled:
        from app.demo import ensure_demo_repository
        await ensure_demo_repository()
    logger.info("RepoMind started successfully")
    yield
    await get_knowledge_service().close()
    await close_db()
    logger.info("RepoMind shut down")


def create_app() -> FastAPI:
    settings = get_settings()
    
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Repository-Level Autonomous Software Engineering Intelligence Platform",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
        # RepoMind uses its own logging setup. Avoid FastAPI's optional OTel log bridge.
        telemetry={"logs": False},
    )
    app.state.repository_index_lock = asyncio.Lock()
    
    # CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.auth_origin.rstrip("/")] if settings.auth_required else ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    
    # Global error handler
    @app.exception_handler(RepoMindError)
    async def repomind_error_handler(request: Request, exc: RepoMindError):
        status_code = 500
        if "NotFound" in exc.__class__.__name__:
            status_code = 404
        elif "Validation" in exc.__class__.__name__:
            status_code = 422
        elif "Authorization" in exc.__class__.__name__:
            status_code = 403
        
        return JSONResponse(
            status_code=status_code,
            content={
                "error": exc.__class__.__name__,
                "message": exc.message,
                "details": exc.details,
                "timestamp": datetime.now(timezone.utc).isoformat()
            }
        )
    
    # Register routers
    prefix = settings.api_prefix
    app.include_router(auth.router, prefix=prefix)
    app.include_router(health.router, prefix=prefix)
    for router in (repositories, intelligence, analysis, workflows, verification, reviews, reports, team_access):
        app.include_router(router.router, prefix=prefix, dependencies=[Depends(auth.require_session)])
    
    return app


app = create_app()
