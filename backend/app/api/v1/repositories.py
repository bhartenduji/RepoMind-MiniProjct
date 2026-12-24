import asyncio
import hashlib
import json
from fastapi import APIRouter, Depends, BackgroundTasks, HTTPException, Body, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update, delete
from datetime import datetime, timezone
from pathlib import Path
import re
import shutil
import uuid

from app.db.engine import get_session
from app.db.auth_models import RepositoryAuditEvent, RepositoryShare
from app.core.repository_audit import record_repository_event
from app.db.models import RepositoryModel, JobModel, FileModel, SymbolModel, AnalysisModel, WorkflowModel, WorkspaceResult
from app.schemas.repository import (
    RepositoryCreate, RepositoryResponse, RepositoryListResponse,
    RepositoryStatus, RepositorySource, RepositorySummary,
    RepositoryArchitectureResponse, ArchitectureNode, ArchitectureEdge, ArchitectureStatistics,
    RepositoryUpdate, RepositoryIndexRequest, RepositoryFileItem, RepositoryFilesResponse
)
from app.schemas.common import JobResponse, StatusEnum
from app.core.config import get_settings
from app.core.logging import get_logger
from app.core.errors import NotFoundError, ValidationError, to_http_exception
from app.knowledge.service import get_knowledge_service
from app.api.v1.team_access import visible_repositories
from app.api.v1.repository_preflight import (
    RepositoryPreflightRequest, RepositoryPreflightResponse,
    RepositoryPreflightError, check_github_repository,
)
from app.api.v1.pull_request_diff import fetch_pull_request_diff, PullRequestDiffError

router = APIRouter(prefix="/repositories", tags=["repositories"])
logger = get_logger("api.repositories")
_HOSTED_GITHUB_URL = re.compile(r"https://github\.com/[A-Za-z0-9-]+/[A-Za-z0-9_.-]+/?", re.IGNORECASE)


@router.post("/preflight", response_model=RepositoryPreflightResponse)
async def preflight_repository(data: RepositoryPreflightRequest):
    try:
        return await check_github_repository(data)
    except RepositoryPreflightError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc


def _validate_hosted_source(url: str | None, path: str | None) -> None:
    if path is not None:
        raise HTTPException(422, "Server folder paths are unavailable in the hosted workspace. Use a GitHub URL.")
    if url is not None and not _HOSTED_GITHUB_URL.fullmatch(url):
        raise HTTPException(422, "Use an HTTPS GitHub repository URL in the hosted workspace.")


def _to_response(repo: RepositoryModel) -> RepositoryResponse:
    from app.demo import DEMO_REPOSITORY_ID
    return RepositoryResponse(
        id=repo.id,
        name=repo.name,
        source=RepositorySource(repo.source),
        path=repo.path,
        url=repo.url,
        branch=repo.branch,
        description=repo.description,
        status=RepositoryStatus(repo.status),
        last_indexed_commit=repo.last_indexed_commit,
        file_count=repo.file_count,
        symbol_count=repo.symbol_count,
        language_distribution=repo.language_distribution or {},
        created_at=repo.created_at,
        updated_at=repo.updated_at,
        index_errors=repo.index_errors or [],
        has_access_token=bool(repo.access_token),
        is_demo=repo.id == DEMO_REPOSITORY_ID,
    )


@router.post("", response_model=RepositoryResponse, status_code=201)
async def create_repository(
    data: RepositoryCreate,
    request: Request,
    session: AsyncSession = Depends(get_session)
):
    settings = get_settings()
    if settings.auth_github_public:
        _validate_hosted_source(data.url, data.path)
        if data.source == RepositorySource.LOCAL:
            raise HTTPException(422, "Use a GitHub repository in the hosted workspace.")
    # Validate based on source type
    if data.source == RepositorySource.LOCAL:
        if not data.path:
            raise to_http_exception(ValidationError("Local repositories require a path"), 422)
        path = Path(data.path)
        if not path.exists():
            raise to_http_exception(ValidationError(f"Path does not exist: {data.path}"), 422)
        if not path.is_dir():
            raise to_http_exception(ValidationError(f"Path is not a directory: {data.path}"), 422)
    elif data.source == RepositorySource.GIT_URL:
        if not data.url:
            raise to_http_exception(ValidationError("Git URL repositories require a url"), 422)
    elif data.source == RepositorySource.GITHUB:
        if not data.url:
            raise to_http_exception(ValidationError("GitHub repositories require a url"), 422)
    
    repo = RepositoryModel(
        id=str(uuid.uuid4()),
        name=data.name,
        source=data.source.value,
        path=data.path,
        url=data.url,
        branch=data.branch or "main",
        description=data.description,
        access_token=data.access_token,
        owner_user_id=getattr(request.state, "auth_user_id", None) if settings.auth_required else None,
        status=RepositoryStatus.REGISTERED.value,
    )
    session.add(repo)
    record_repository_event(session, request, repo.id, "repository_created")
    await session.commit()
    await session.refresh(repo)
    
    logger.info(f"Repository registered: {repo.name} (id={repo.id})")
    return _to_response(repo)


@router.patch("/{repository_id}", response_model=RepositoryResponse)
async def update_repository(
    repository_id: str,
    data: RepositoryUpdate,
    request: Request,
    session: AsyncSession = Depends(get_session)
):
    repo = await session.get(RepositoryModel, repository_id)
    from app.demo import DEMO_REPOSITORY_ID
    if repository_id == DEMO_REPOSITORY_ID:
        raise HTTPException(403, "The demo repository is read only.")
    if not repo or repo.status == RepositoryStatus.REMOVED.value:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)

    if get_settings().auth_github_public:
        _validate_hosted_source(data.url, data.path)

    if data.name is not None:
        repo.name = data.name
    if data.description is not None:
        repo.description = data.description
    if data.branch is not None:
        repo.branch = data.branch
    if data.access_token is not None:
        repo.access_token = data.access_token
    if data.url is not None:
        repo.url = data.url
    if data.path is not None:
        repo.path = data.path

    repo.updated_at = datetime.now(timezone.utc)
    changed_fields = sorted(data.model_fields_set)
    record_repository_event(session, request, repository_id, "repository_updated",
                             ",".join(changed_fields)[:255])
    await session.commit()
    await session.refresh(repo)
    return _to_response(repo)


@router.get("", response_model=RepositoryListResponse)
async def list_repositories(
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    statement = select(RepositoryModel).where(
        RepositoryModel.status != RepositoryStatus.REMOVED.value
    )
    if get_settings().auth_required:
        owner_user_id = getattr(request.state, "auth_user_id", None)
        if not owner_user_id:
            raise HTTPException(401, "Sign in to access this workspace.")
        statement = statement.where(visible_repositories(owner_user_id))
    result = await session.execute(statement.order_by(RepositoryModel.created_at.desc()))
    repos = result.scalars().all()
    return RepositoryListResponse(
        repositories=[_to_response(r) for r in repos],
        total=len(repos)
    )


@router.get("/{repository_id}", response_model=RepositoryResponse)
async def get_repository(
    repository_id: str,
    session: AsyncSession = Depends(get_session)
):
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or repo.status == RepositoryStatus.REMOVED.value:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)
    return _to_response(repo)


@router.get("/{repository_id}/pull-requests/{number}/diff")
async def get_pull_request_diff(
    repository_id: str,
    number: int,
    session: AsyncSession = Depends(get_session),
):
    if number < 1:
        raise HTTPException(422, 'Pull request number must be positive.')
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or repo.status == RepositoryStatus.REMOVED.value:
        raise HTTPException(404, 'Repository not found.')
    if not repo.url:
        raise HTTPException(422, 'PR import requires a GitHub repository URL.')
    try:
        diff = await fetch_pull_request_diff(repo.url, number, repo.access_token)
    except PullRequestDiffError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    return {'repository_id': repository_id, 'number': number, 'diff': diff}


@router.get("/{repository_id}/files", response_model=RepositoryFilesResponse)
async def list_repository_files(
    repository_id: str,
    session: AsyncSession = Depends(get_session)
):
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or repo.status == RepositoryStatus.REMOVED.value:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)

    files_stmt = select(FileModel).where(FileModel.repository_id == repository_id).order_by(FileModel.path.asc())
    files = (await session.execute(files_stmt)).scalars().all()

    sym_counts_stmt = (
        select(SymbolModel.file_id, func.count(SymbolModel.id))
        .where(SymbolModel.repository_id == repository_id)
        .group_by(SymbolModel.file_id)
    )
    sym_counts_res = await session.execute(sym_counts_stmt)
    sym_count_map = dict(sym_counts_res.all())

    items = [
        RepositoryFileItem(
            id=f.id,
            path=f.path,
            language=f.language,
            file_type=f.file_type or "unknown",
            size_bytes=f.size_bytes or 0,
            line_count=f.line_count or 0,
            symbol_count=sym_count_map.get(f.id, 0),
            parse_error=f.parse_error,
            indexed_at_commit=f.indexed_at_commit,
            created_at=f.created_at,
        )
        for f in files
    ]

    return RepositoryFilesResponse(
        repository_id=repository_id,
        files=items,
        total=len(items),
    )


@router.post("/{repository_id}/index", response_model=JobResponse)
async def index_repository(
    repository_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    body: RepositoryIndexRequest = Body(None),
    session: AsyncSession = Depends(get_session)
):
    repo = await session.get(RepositoryModel, repository_id)
    from app.demo import DEMO_REPOSITORY_ID
    if repository_id == DEMO_REPOSITORY_ID:
        raise HTTPException(403, "The demo repository is read only.")
    if not repo:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)
    if (body and body.access_token and get_settings().auth_required
            and repo.owner_user_id != getattr(request.state, "auth_user_id", None)):
        raise HTTPException(403, "Only the repository owner can change its access token.")
    values = {"status": RepositoryStatus.INDEXING.value, "updated_at": datetime.now(timezone.utc)}
    if body:
        if body.access_token: values["access_token"] = body.access_token
        if body.branch: values["branch"] = body.branch
    reservation = await session.execute(update(RepositoryModel).where(
        RepositoryModel.id == repository_id,
        RepositoryModel.status.notin_([RepositoryStatus.INDEXING.value, RepositoryStatus.REMOVED.value]),
    ).values(**values))
    if reservation.rowcount != 1:
        await session.rollback()
        current = await session.get(RepositoryModel, repository_id)
        if not current or current.status == RepositoryStatus.REMOVED.value:
            raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)
        raise HTTPException(status_code=409, detail="Repository indexing is already in progress")
    job = JobModel(repository_id=repository_id, job_type="indexing",
                   status=StatusEnum.PENDING.value, progress=0.0)
    session.add(job)
    record_repository_event(session, request, repository_id, "index_requested", job.id)
    await session.commit()
    await session.refresh(job)
    background_tasks.add_task(
        _run_indexing, repository_id, job.id, request.app.state.repository_index_lock,
        getattr(request.state, "auth_user_id", None),
    )
    logger.info(f"Indexing queued for repository {repository_id} (job={job.id})")
    return JobResponse(job_id=job.id, status=StatusEnum.PENDING,
                       created_at=job.created_at, progress=job.progress)
async def _run_indexing(repository_id: str, job_id: str, lock: asyncio.Lock, actor_id: str | None = None):
    """Background task for repository indexing."""
    from app.db.engine import get_session_factory
    from app.ingestion.pipeline import IngestionPipeline
    factory = get_session_factory()
    async with lock, factory() as session:
        try:
            if get_settings().auth_required:
                from app.api.v1.team_access import repository_permission

                permission = await repository_permission(session, actor_id or "", repository_id)
                if permission not in {"owner", "editor"}:
                    job = await session.get(JobModel, job_id)
                    repo = await session.get(RepositoryModel, repository_id)
                    if job:
                        job.status = StatusEnum.BLOCKED.value
                        job.error = "Repository access changed before indexing started."
                        job.completed_at = datetime.now(timezone.utc)
                    if repo and repo.status == RepositoryStatus.INDEXING.value:
                        repo.status = (RepositoryStatus.STALE.value if repo.last_indexed_commit
                                       else RepositoryStatus.REGISTERED.value)
                    await session.commit()
                    return
            pipeline = IngestionPipeline(repository_id=repository_id, session=session)
            await pipeline.run(job_id=job_id)
        except Exception as e:
            logger.exception(f"Unhandled indexing pipeline error for repo {repository_id}: {e}")
            await session.rollback()
            job = await session.get(JobModel, job_id)
            repo = await session.get(RepositoryModel, repository_id)
            if job:
                job.status = StatusEnum.FAILED.value
                job.error = "Indexing failed unexpectedly. Check server logs."
                job.completed_at = datetime.now(timezone.utc)
            if repo and repo.status == RepositoryStatus.INDEXING.value:
                repo.status = (RepositoryStatus.STALE.value if repo.last_indexed_commit
                               else RepositoryStatus.INDEX_FAILED.value)
            await session.commit()


@router.get("/{repository_id}/status", response_model=dict)
async def get_repository_status(repository_id: str, session: AsyncSession = Depends(get_session)):
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or repo.status == RepositoryStatus.REMOVED.value:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)
    latest_result = await session.execute(select(JobModel).where(
        JobModel.repository_id == repository_id).order_by(JobModel.created_at.desc()).limit(1))
    latest_job = latest_result.scalar_one_or_none()
    index_result = await session.execute(select(JobModel).where(
        JobModel.repository_id == repository_id, JobModel.job_type == "indexing"
    ).order_by(JobModel.created_at.desc()).limit(1))
    latest_index = index_result.scalar_one_or_none()
    analyses_result = await session.execute(select(AnalysisModel).where(
        AnalysisModel.repository_id == repository_id).order_by(AnalysisModel.created_at.desc()))
    analyses = analyses_result.scalars().all()
    arch = next((a.status for a in analyses if "arch" in a.analysis_type.lower()), None)
    bug = next((a.status for a in analyses if any(k in a.analysis_type.lower() for k in ("bug", "defect"))), None)
    records_result = await session.execute(select(WorkspaceResult).where(
        WorkspaceResult.repository_id == repository_id,
        WorkspaceResult.record_type.in_(["proposal", "verification"])
    ).order_by(WorkspaceResult.created_at.desc()))
    records = records_result.scalars().all()
    proposal = next((r.payload.get("status") for r in records if r.record_type == "proposal"), None)
    verification = next((r.payload.get("status") for r in records if r.record_type == "verification"), None)
    workflow_result = await session.execute(select(WorkflowModel).where(
        WorkflowModel.repository_id == repository_id
    ).order_by(WorkflowModel.created_at.desc()).limit(1))
    latest_workflow = workflow_result.scalar_one_or_none()
    return {
        "repository_id": repo.id, "name": repo.name, "status": repo.status,
        "file_count": repo.file_count, "symbol_count": repo.symbol_count,
        "last_indexed_commit": repo.last_indexed_commit,
        "latest_job": {"id": latest_job.id, "status": latest_job.status,
                       "progress": latest_job.progress,
                       "created_at": latest_job.created_at.isoformat() if latest_job.created_at else None,
                       "error": latest_job.error} if latest_job else None,
        "latest_index_job": {"id": latest_index.id, "status": latest_index.status,
                             "progress": latest_index.progress,
                             "error": latest_index.error} if latest_index else None,
        "pipeline": {"index": latest_index.status if latest_index else None,
                     "architecture": arch, "bug": bug, "proposal": proposal,
                     "verification": verification},
        "workflow_status": latest_workflow.status if latest_workflow else None,
    }


@router.get("/{repository_id}/summary", response_model=RepositorySummary)
async def get_repository_summary(
    repository_id: str,
    session: AsyncSession = Depends(get_session)
):
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or repo.status == RepositoryStatus.REMOVED.value:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)
    
    files_res = await session.execute(
        select(FileModel).where(FileModel.repository_id == repository_id)
    )
    files = files_res.scalars().all()
    
    test_file_count = sum(1 for f in files if f.file_type == "test")
    parse_errors = sum(1 for f in files if f.parse_error)
    
    module_dirs = {
        str(Path(f.path).parent).replace("\\", "/")
        for f in files
        if str(Path(f.path).parent) not in (".", "")
    }
    
    lang_dist: dict[str, int] = {}
    for f in files:
        if f.language:
            lang_dist[f.language] = lang_dist.get(f.language, 0) + 1
            
    sym_count_res = await session.execute(
        select(func.count(SymbolModel.id)).where(SymbolModel.repository_id == repository_id)
    )
    symbol_count = sym_count_res.scalar_one() or 0

    last_completed_index = (await session.scalars(select(JobModel).where(
        JobModel.repository_id == repository_id,
        JobModel.job_type == "indexing",
        JobModel.status == StatusEnum.COMPLETED.value,
    ).order_by(JobModel.completed_at.desc()).limit(1))).first()

    from app.core.metric_dictionary import (
        REPOSITORY_SUMMARY_METRIC_VERSION, REPOSITORY_SUMMARY_METRICS,
    )
    
    return RepositorySummary(
        id=repo.id,
        name=repo.name,
        file_count=len(files),
        symbol_count=symbol_count,
        language_distribution=lang_dist,
        module_count=len(module_dirs),
        test_file_count=test_file_count,
        parse_errors=parse_errors,
        last_indexed_commit=repo.last_indexed_commit,
        dependency_hotspots=[],
        index_status=repo.status,
        index_job_id=last_completed_index.id if last_completed_index else None,
        indexed_at=last_completed_index.completed_at if last_completed_index else None,
        metric_version=REPOSITORY_SUMMARY_METRIC_VERSION,
        metric_definitions=REPOSITORY_SUMMARY_METRICS,
    )


@router.get("/{repository_id}/architecture", response_model=RepositoryArchitectureResponse)
async def get_repository_architecture(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or repo.status == RepositoryStatus.REMOVED.value:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)

    knowledge_svc = get_knowledge_service()
    graph_store = await knowledge_svc.get_graph_store()
    subgraph = await graph_store.query_subgraph(repository_id, max_depth=5)

    nodes = [
        ArchitectureNode(
            id=n.id,
            label=n.label,
            properties=n.properties,
        )
        for n in subgraph.nodes
    ]
    edges = [
        ArchitectureEdge(
            source_id=e.source_id,
            target_id=e.target_id,
            relationship=e.relationship,
            properties=e.properties,
        )
        for e in subgraph.edges
    ]

    node_counts: dict[str, int] = {}
    for n in nodes:
        node_counts[n.label] = node_counts.get(n.label, 0) + 1

    edge_counts: dict[str, int] = {}
    for e in edges:
        edge_counts[e.relationship] = edge_counts.get(e.relationship, 0) + 1

    stats = ArchitectureStatistics(
        total_nodes=len(nodes),
        total_edges=len(edges),
        node_counts_by_type=node_counts,
        edge_counts_by_type=edge_counts,
    )

    completed_index = (await session.scalars(select(JobModel).where(
        JobModel.repository_id == repository_id,
        JobModel.job_type == "indexing",
        JobModel.status == StatusEnum.COMPLETED.value,
    ).order_by(JobModel.completed_at.desc()).limit(1))).first()

    from app.core.metric_dictionary import ARCHITECTURE_METRIC_VERSION, ARCHITECTURE_METRICS

    return RepositoryArchitectureResponse(
        repository_id=repository_id,
        graph_state=("ready" if subgraph.nodes else
                     "indexing" if repo.status == RepositoryStatus.INDEXING.value else
                     "reindex_required" if repo.file_count else "empty"),
        indexed_commit=repo.last_indexed_commit,
        index_status=repo.status,
        index_job_id=completed_index.id if completed_index else None,
        indexed_at=completed_index.completed_at if completed_index else None,
        metric_version=ARCHITECTURE_METRIC_VERSION,
        metric_definitions=ARCHITECTURE_METRICS,
        graph_depth_limit=5,
        nodes=nodes,
        edges=edges,
        statistics=stats,
    )


@router.get("/{repository_id}/architecture/export")
async def export_repository_architecture(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Download a deterministic graph snapshot with its indexed commit."""
    graph = await get_repository_architecture(repository_id, session)
    payload = graph.model_dump(mode="json")
    payload["format"] = "repomind-architecture-v1"
    payload["nodes"].sort(key=lambda node: node["id"])
    payload["edges"].sort(key=lambda edge: (
        edge["source_id"], edge["target_id"], edge["relationship"],
        json.dumps(edge["properties"], sort_keys=True, ensure_ascii=False),
    ))
    content = json.dumps(payload, sort_keys=True, ensure_ascii=False,
                         separators=(",", ":")).encode("utf-8")
    checksum = hashlib.sha256(content).hexdigest()
    return Response(content=content, media_type="application/json", headers={
        "Content-Disposition": f'attachment; filename="repomind-architecture-{repository_id}.json"',
        "Cache-Control": "private, no-store",
        "ETag": f'"{checksum}"',
    })


@router.get("/{repository_id}/er-diagram")
async def get_repository_er_diagram(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Returns detected database entities and Mermaid ER diagram."""
    from app.parsers.database_schema import DatabaseSchemaExtractor
    repo = await session.get(RepositoryModel, repository_id)
    if not repo:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)

    files_res = await session.execute(
        select(FileModel).where(FileModel.repository_id == repository_id)
    )
    files = files_res.scalars().all()

    file_contents = {}
    repo_dir = Path(repo.path) if repo.path else None
    if repo_dir and repo_dir.exists():
        for f in files:
            p = repo_dir / f.path
            if p.exists() and p.is_file() and (f.path.endswith(".py") or f.path.endswith(".sql")):
                try:
                    file_contents[f.path.replace("\\", "/")] = p.read_text(encoding="utf-8", errors="ignore")
                except Exception:
                    pass

    extractor = DatabaseSchemaExtractor()
    result = extractor.analyze_repository(file_contents)
    return result.model_dump()


@router.get("/{repository_id}/routes")
async def get_repository_routes(
    repository_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Returns detected API endpoints and request workflow sequence diagram."""
    from app.parsers.api_routes import ApiRouteExtractor
    repo = await session.get(RepositoryModel, repository_id)
    if not repo:
        raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)

    files_res = await session.execute(
        select(FileModel).where(FileModel.repository_id == repository_id)
    )
    files = files_res.scalars().all()

    file_contents = {}
    repo_dir = Path(repo.path) if repo.path else None
    if repo_dir and repo_dir.exists():
        for f in files:
            p = repo_dir / f.path
            if p.exists() and p.is_file() and (f.path.endswith(".py") or f.path.endswith(".sql")):
                try:
                    file_contents[f.path.replace("\\", "/")] = p.read_text(encoding="utf-8", errors="ignore")
                except Exception:
                    pass

    extractor = ApiRouteExtractor()
    result = extractor.analyze_repository(file_contents)
    return result.model_dump()


@router.get("/{repository_id}/audit")
async def list_repository_audit(repository_id: str, request: Request, response: Response,
                                session: AsyncSession = Depends(get_session)):
    from app.api.v1.team_access import require_permission

    actor_id = getattr(request.state, "auth_user_id", None)
    if not actor_id:
        raise HTTPException(401, "Sign in to inspect repository history.")
    await require_permission(session, actor_id, repository_id, "owner")
    response.headers["Cache-Control"] = "no-store"
    events = (await session.scalars(select(RepositoryAuditEvent).where(
        RepositoryAuditEvent.repository_id == repository_id,
    ).order_by(RepositoryAuditEvent.occurred_at.desc(), RepositoryAuditEvent.id.desc()).limit(100))).all()
    return [{"id": event.id, "repository_id": event.repository_id,
             "actor_id": event.actor_id, "action": event.action,
             "detail": event.detail, "occurred_at": event.occurred_at} for event in events]


@router.delete("/{repository_id}", status_code=204)
async def delete_repository(
    repository_id: str,
    request: Request,
    session: AsyncSession = Depends(get_session)
):
    from app.demo import DEMO_REPOSITORY_ID
    if repository_id == DEMO_REPOSITORY_ID:
        raise HTTPException(403, "The demo repository is read only.")

    # Serialize deletion with index jobs so a queued or running job cannot
    # recreate repository data after it has been removed.
    async with request.app.state.repository_index_lock:
        repo = await session.get(RepositoryModel, repository_id)
        if not repo or repo.status == RepositoryStatus.REMOVED.value:
            raise to_http_exception(NotFoundError(f"Repository not found: {repository_id}"), 404)

        try:
            knowledge = get_knowledge_service()
            graph_store = await knowledge.get_graph_store()
            vector_store = await knowledge.get_vector_store()

            # Remove graph and vector data before acknowledging deletion. These
            # operations are idempotent, so a failed request can safely be retried.
            await graph_store.delete_nodes_by_property("Repository", "id", repository_id)
            await graph_store.delete_nodes_by_property("", "repository_id", repository_id)
            await vector_store.delete_by_repository(repository_id)
            await vector_store.save()
            if hasattr(graph_store, "save_snapshot"):
                await graph_store.save_snapshot()

            # Hosted Git checkouts live only in repos_dir/<repository_id>.
            # Never remove a developer-owned local source directory.
            if repo.source in {RepositorySource.GIT_URL.value, RepositorySource.GITHUB.value} and repo.path:
                repos_root = get_settings().repos_dir.resolve()
                checkout = Path(repo.path)
                expected_checkout = repos_root / repository_id
                if checkout.absolute() == expected_checkout:
                    if checkout.is_symlink():
                        checkout.unlink()
                    elif checkout.is_dir():
                        shutil.rmtree(checkout)

            # Keep only a minimal repository tombstone and the actor-stamped
            # removal audit event. Remove user-visible outputs and credentials.
            for model in (SymbolModel, FileModel, AnalysisModel, WorkflowModel, JobModel, WorkspaceResult):
                await session.execute(delete(model).where(model.repository_id == repository_id))
            await session.execute(delete(RepositoryShare).where(RepositoryShare.repository_id == repository_id))
            repo.status = RepositoryStatus.REMOVED.value
            repo.path = None
            repo.url = None
            repo.branch = None
            repo.description = None
            repo.access_token = None
            repo.owner_user_id = None
            repo.file_count = 0
            repo.symbol_count = 0
            repo.language_distribution = {}
            repo.index_errors = []
            repo.last_indexed_commit = None
            repo.name = "Removed repository"
            repo.updated_at = datetime.now(timezone.utc)
            record_repository_event(session, request, repository_id, "repository_removed")
            await session.commit()
        except Exception:
            await session.rollback()
            logger.exception("Repository removal failed for %s", repository_id)
            raise HTTPException(503, "Repository data could not be fully removed. Retry after checking service health.") from None
    logger.info("Repository data removed: %s", repository_id)


@router.get("/{repository_id}/workspace")
async def repository_workspace(repository_id: str, file: str = "", mode: str = "working", kind: str = "diff", session: AsyncSession = Depends(get_session)):
    """Read current checkout content and changes without modifying the repository."""
    import asyncio
    from app.ingestion.workspace import read_workspace
    repo = await session.get(RepositoryModel, repository_id)
    if not repo or not repo.path:
        raise HTTPException(404, "Repository checkout not found")
    try:
        return await asyncio.to_thread(read_workspace, repo.path, file, mode, kind)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except (OSError, RuntimeError) as exc:
        raise HTTPException(422, str(exc))
