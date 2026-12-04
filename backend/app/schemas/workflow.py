from datetime import datetime
from typing import Any, Optional
from pydantic import BaseModel, Field
from app.schemas.common import StatusEnum


class WorkflowCreateRequest(BaseModel):
    repository_id: str = Field(..., description="Target repository ID")
    request: str = Field(..., min_length=3, description="Task request or bug description")
    max_steps: Optional[int] = Field(default=50, ge=1, le=200)
    timeout_seconds: Optional[int] = Field(default=300, ge=10, le=3600)


class WorkflowCreateResponse(BaseModel):
    workflow_id: str
    repository_id: str
    status: StatusEnum
    created_at: datetime


class WorkflowDetailResponse(BaseModel):
    id: str
    repository_id: str
    request: str
    status: str
    steps_executed: int = 0
    plan: Optional[dict[str, Any]] = None
    agent_outputs: Optional[dict[str, Any]] = None
    proposed_changes: Optional[dict[str, Any]] = None
    verification_results: Optional[dict[str, Any]] = None
    approval_status: Optional[str] = None
    report: Optional[dict[str, Any]] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
