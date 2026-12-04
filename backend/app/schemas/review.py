from datetime import datetime
from typing import Any, Optional
from pydantic import BaseModel, Field


class CodeReviewRequest(BaseModel):
    repository_id: str
    diff_text: str
    target_files: Optional[list[str]] = None


class CodeReviewResponse(BaseModel):
    repository_id: str
    findings: list[dict[str, Any]] = []
    risk_score: float
    risk_category: str
    patch_prediction: str
    approval_recommendation: str
    evidence: list[dict[str, Any]] = []


class TestGenerateRequest(BaseModel):
    repository_id: str
    target_file: str = "app/service.py"
    code_snippet: Optional[str] = None


class TestGenerateResponse(BaseModel):
    repository_id: str
    test_path: str
    code: str
    target_file: str
    findings: list[dict[str, Any]] = []


class ProposalCreateRequest(BaseModel):
    repository_id: str
    title: str
    description: str
    diff_text: str
    target_branch: str = "main"
    proposed_branch: str = "feature/repomind-proposal"


class ProposalApprovalRequest(BaseModel):
    reviewer: str = Field(default="human_reviewer")
    comments: Optional[str] = None


class ProposalRejectRequest(BaseModel):
    reviewer: str = Field(default="human_reviewer")
    reason: str = Field(default="Rejected by reviewer")


class ProposalResponse(BaseModel):
    proposal_id: str
    repository_id: str
    title: str
    description: str
    target_branch: str
    proposed_branch: str
    diff_text: str
    risk_score: float
    risk_category: str
    status: str
    approved_by: Optional[str] = None
    approval_comments: Optional[str] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
