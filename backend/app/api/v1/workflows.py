from fastapi import APIRouter, Depends, BackgroundTasks, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import datetime, timezone
import uuid

from app.db.engine import get_session, get_session_factory
from app.db.models import WorkflowModel, RepositoryModel
from app.schemas.workflow import (
    WorkflowCreateRequest,
    WorkflowCreateResponse,
    WorkflowDetailResponse,
)
from app.schemas.common import StatusEnum
from app.orchestration.workflow import WorkflowOrchestrator
from app.core.logging import get_logger
from app.core.repository_audit import record_repository_event

router = APIRouter(prefix="/workflows", tags=["workflows"])
logger = get_logger("api.workflows")


async def _run_workflow_background(workflow_id: str, repository_id: str, user_request: str, max_steps: int, timeout_seconds: int, actor_id: str | None = None):
    factory = get_session_factory()
    async with factory() as session:
        try:
            workflow = await session.get(WorkflowModel, workflow_id)
            if not workflow or workflow.status == StatusEnum.CANCELLED.value:
                return
            from app.core.config import get_settings
            if get_settings().auth_required:
                from app.api.v1.team_access import repository_permission

                permission = await repository_permission(session, actor_id or "", repository_id)
                if permission not in {"owner", "editor"}:
                    workflow = await session.get(WorkflowModel, workflow_id)
                    if workflow:
                        workflow.status = StatusEnum.BLOCKED.value
                        workflow.report = {"error": "Repository access changed before the workflow started."}
                        workflow.completed_at = datetime.now(timezone.utc)
                        await session.commit()
                    return
            orchestrator = WorkflowOrchestrator(
                workflow_id=workflow_id,
                repository_id=repository_id,
                user_request=user_request,
                session=session,
                max_steps=max_steps,
                timeout_seconds=timeout_seconds,
            )
            await orchestrator.execute()
        except Exception as e:
            logger.exception(f"Background workflow {workflow_id} failed: {e}")
            await session.rollback()
            workflow = await session.get(WorkflowModel, workflow_id)
            if workflow:
                workflow.status = StatusEnum.FAILED.value
                workflow.report = {"error": "Workflow failed unexpectedly. Check server logs."}
                workflow.completed_at = datetime.now(timezone.utc)
                await session.commit()


@router.post("", response_model=WorkflowCreateResponse, status_code=201)
async def create_workflow(
    request: WorkflowCreateRequest,
    background_tasks: BackgroundTasks,
    http_request: Request,
    session: AsyncSession = Depends(get_session),
):
    repo = await session.get(RepositoryModel, request.repository_id)
    if not repo:
        raise HTTPException(status_code=404, detail="Repository not found")

    workflow_id = str(uuid.uuid4())
    wf = WorkflowModel(
        id=workflow_id,
        repository_id=request.repository_id,
        request=request.request,
        status=StatusEnum.RUNNING.value,
        steps_executed=0,
    )
    session.add(wf)
    record_repository_event(session, http_request, request.repository_id,
                            "workflow_requested", workflow_id)
    await session.commit()

    background_tasks.add_task(
        _run_workflow_background,
        workflow_id,
        request.repository_id,
        request.request,
        request.max_steps or 50,
        request.timeout_seconds or 300,
        getattr(http_request.state, "auth_user_id", None),
    )

    return WorkflowCreateResponse(
        workflow_id=workflow_id,
        repository_id=request.repository_id,
        status=StatusEnum.RUNNING,
        created_at=wf.created_at,
    )


@router.get("/{workflow_id}", response_model=WorkflowDetailResponse)
async def get_workflow(
    workflow_id: str,
    session: AsyncSession = Depends(get_session),
):
    wf = await session.get(WorkflowModel, workflow_id)
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")

    return WorkflowDetailResponse(
        id=wf.id,
        repository_id=wf.repository_id,
        request=wf.request,
        status=wf.status,
        steps_executed=wf.steps_executed,
        plan=wf.plan,
        agent_outputs=wf.agent_outputs,
        proposed_changes=wf.proposed_changes,
        verification_results=wf.verification_results,
        approval_status=wf.approval_status,
        report=wf.report,
        created_at=wf.created_at,
        updated_at=wf.updated_at,
        completed_at=wf.completed_at,
    )


@router.post("/{workflow_id}/cancel")
async def cancel_workflow(
    workflow_id: str,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    cancelled = WorkflowOrchestrator.cancel_workflow(workflow_id)
    wf = await session.get(WorkflowModel, workflow_id)
    if wf and wf.status in {StatusEnum.PENDING.value, StatusEnum.RUNNING.value}:
        wf.status = StatusEnum.CANCELLED.value
        wf.updated_at = datetime.now(timezone.utc)
        record_repository_event(session, request, wf.repository_id,
                                "workflow_cancelled", workflow_id)
        await session.commit()
        return {"success": True, "workflow_id": workflow_id, "cancelled": True,
                "status": StatusEnum.CANCELLED.value}
    return {"success": bool(wf), "workflow_id": workflow_id, "cancelled": cancelled,
            "status": wf.status if wf else "not_found"}
