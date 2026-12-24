from asyncio import to_thread
from pathlib import Path
import subprocess
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.config import get_settings
from app.core.repository_audit import record_repository_event
from app.db.engine import get_session
from app.db.models import RepositoryModel, WorkspaceResult
from app.sandbox.docker_sandbox import check_docker_engine
from app.sandbox.verifier import VerificationService
from app.schemas.verification import VerificationRunRequest, VerificationRunResponse

router = APIRouter(prefix="/verification", tags=["verification"])


def _safe_test_summary(payload: dict) -> dict[str, int]:
    summary = payload.get("test_summary") or {}
    return {
        key: value for key, value in summary.items()
        if key in {"total", "passed", "failed", "errors", "skipped"}
        and isinstance(value, int) and not isinstance(value, bool)
    }

_docker_desktop_paths = (
    Path(r"C:\Program Files\Docker\Docker\Docker Desktop.exe"),
    Path(r"C:\Program Files (x86)\Docker\Docker\Docker Desktop.exe"),
)


@router.get("/sandbox-status")
async def get_sandbox_status():
    """Returns real-time status of Docker Sandbox and daemon connectivity."""
    settings = get_settings()
    engine = await to_thread(check_docker_engine)
    message = engine.message
    if not settings.docker_sandbox_enabled:
        message = "Docker sandbox is disabled in the backend configuration."
    elif engine.running:
        message = "Ephemeral Docker Sandbox is active."

    return {
        "docker_installed": engine.installed,
        "desktop_exe_found": any(path.is_file() for path in _docker_desktop_paths),
        "daemon_running": engine.running,
        "sandbox_enabled": settings.docker_sandbox_enabled,
        "memory_limit": settings.sandbox_memory_limit,
        "cpu_limit": settings.sandbox_cpu_limit,
        "timeout_seconds": settings.sandbox_timeout_seconds,
        "network_disabled": True,
        "message": message,
    }


@router.post("/start-docker-daemon")
async def start_docker_daemon():
    """Starts Docker Desktop on Windows to activate the ephemeral container sandbox."""
    for p in _docker_desktop_paths:
        if p.exists():
            try:
                subprocess.Popen([str(p)])
                return {
                    "status": "starting",
                    "message": "Docker Desktop process started in background. Daemon will initialize in 15-30 seconds.",
                }
            except Exception as e:
                raise HTTPException(status_code=500, detail=f"Failed to launch Docker Desktop: {e}")

    raise HTTPException(status_code=404, detail="Docker Desktop executable not found on disk.")


@router.post("/run", response_model=VerificationRunResponse)
async def run_verification(payload: VerificationRunRequest, request: Request,
                           session: AsyncSession = Depends(get_session)):
    repo = await session.get(RepositoryModel, payload.repository_id)
    if not repo or repo.status == "removed":
        raise HTTPException(status_code=404, detail=f"Repository not found: {payload.repository_id}")
    if not repo.path:
        raise HTTPException(status_code=422, detail="Repository has no checkout path to verify")
    repo_path = Path(repo.path).resolve()
    if not repo_path.is_dir():
        raise HTTPException(status_code=404, detail="Repository checkout is unavailable")
    res = await to_thread(
        VerificationService().verify_with_repair_loop,
        workspace_path=repo_path,
        test_command=payload.command,
        initial_files=payload.test_files,
        max_attempts=payload.max_repair_attempts,
    )
    response = VerificationRunResponse(
        run_id=res.run_id, repository_id=payload.repository_id, passed=res.passed,
        status=res.status, attempts_count=res.attempts_count, test_summary=res.test_summary,
        iterations=res.iterations, output_log=res.output_log, error_message=res.error_message,
    )
    session.add(WorkspaceResult(id=response.run_id, record_type="verification",
                                repository_id=payload.repository_id,
                                payload=response.model_dump(mode="json")))
    record_repository_event(session, request, payload.repository_id,
                            "verification_completed", response.run_id)
    await session.commit()
    return response


@router.get("/repositories/{repository_id}/runs")
async def list_repository_verification_runs(repository_id: str, session: AsyncSession = Depends(get_session)):
    """Return recent, content-free verification summaries for review evidence selection."""
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or repo.status == "removed":
        raise HTTPException(status_code=404, detail="Repository not found")
    records = (await session.scalars(select(WorkspaceResult).where(
        WorkspaceResult.repository_id == repository_id,
        WorkspaceResult.record_type == "verification",
    ).order_by(WorkspaceResult.created_at.desc()).limit(25))).all()
    return [{
        "id": record.id,
        "status": record.payload.get("status", "unknown"),
        "passed": bool(record.payload.get("passed")),
        "attempts_count": record.payload.get("attempts_count", 0),
        "test_summary": _safe_test_summary(record.payload),
        "created_at": record.created_at.isoformat() if record.created_at else None,
    } for record in records]


@router.get("/{run_id}", response_model=VerificationRunResponse)
async def get_verification_run(run_id: str, session: AsyncSession = Depends(get_session)):
    record = await session.get(WorkspaceResult, run_id)
    if not record or record.record_type != "verification":
        raise HTTPException(status_code=404, detail=f"Verification run not found: {run_id}")
    return VerificationRunResponse.model_validate(record.payload)
