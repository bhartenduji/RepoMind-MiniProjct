import fnmatch
import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Optional, Any
from pydantic import BaseModel, Field

from app.models.engineering_risk.analyzer import RiskAnalyzer

PROTECTED_BRANCH_PATTERNS = ["main", "master", "release/*", "production", "prod"]


class ProposalStatus(str, Enum):
    PENDING_REVIEW = "PENDING_REVIEW"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    APPLIED = "APPLIED"


class ChangeProposal(BaseModel):
    proposal_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    repository_id: str
    target_branch: str = "main"
    proposed_branch: str = "feature/repomind-change"
    title: str
    description: str
    diff_text: str
    risk_score: float = 0.0
    risk_category: str = "LOW"
    risk_signals: dict[str, Any] = Field(default_factory=dict)
    verification_results: dict[str, Any] = Field(default_factory=dict)
    status: ProposalStatus = ProposalStatus.PENDING_REVIEW
    approved_by: Optional[str] = None
    approval_comments: Optional[str] = None
    created_by_user_id: Optional[str] = None
    decision_actor_id: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: Optional[datetime] = None


class ProposalManager:
    """Manages change proposals, risk verification, and human approval gates."""

    def __init__(self, risk_analyzer: Optional[RiskAnalyzer] = None):
        self.risk_analyzer = risk_analyzer or RiskAnalyzer()
        self._proposals: dict[str, ChangeProposal] = {}

    def is_protected_branch(self, branch_name: str) -> bool:
        clean = branch_name.strip().lower()
        return any(fnmatch.fnmatch(clean, pat) for pat in PROTECTED_BRANCH_PATTERNS)

    def create_proposal(
        self,
        repository_id: str,
        title: str,
        description: str,
        diff_text: str,
        target_branch: str = "main",
        proposed_branch: str = "feature/repomind-update",
        verification_results: Optional[dict[str, Any]] = None,
    ) -> ChangeProposal:
        # Calculate risk score via RiskAnalyzer
        risk_res = self.risk_analyzer.analyze(diff_text=diff_text)
        risk_score = risk_res.result.get("score", 0.0)
        risk_category = risk_res.result.get("category", "LOW")
        risk_signals = risk_res.result.get("signals", {})

        proposal = ChangeProposal(
            repository_id=repository_id,
            target_branch=target_branch,
            proposed_branch=proposed_branch,
            title=title,
            description=description,
            diff_text=diff_text,
            risk_score=risk_score,
            risk_category=risk_category,
            risk_signals=risk_signals,
            verification_results=verification_results or {},
            status=ProposalStatus.PENDING_REVIEW,
        )

        self._proposals[proposal.proposal_id] = proposal
        return proposal

    def get_proposal(self, proposal_id: str) -> Optional[ChangeProposal]:
        return self._proposals.get(proposal_id)

    def list_proposals(self, repository_id: Optional[str] = None) -> list[ChangeProposal]:
        if repository_id:
            return [p for p in self._proposals.values() if p.repository_id == repository_id]
        return list(self._proposals.values())

    def approve_proposal(
        self,
        proposal_id: str,
        reviewer: str = "human_reviewer",
        comments: Optional[str] = None,
    ) -> ChangeProposal:
        proposal = self.get_proposal(proposal_id)
        if not proposal:
            raise ValueError(f"Proposal not found: {proposal_id}")

        if proposal.status != ProposalStatus.PENDING_REVIEW:
            raise ValueError(f"Cannot approve proposal in state: {proposal.status}")

        proposal.status = ProposalStatus.APPROVED
        proposal.approved_by = reviewer
        proposal.approval_comments = comments
        proposal.updated_at = datetime.now(timezone.utc)
        return proposal

    def reject_proposal(
        self,
        proposal_id: str,
        reviewer: str = "human_reviewer",
        reason: str = "Rejected by reviewer",
    ) -> ChangeProposal:
        proposal = self.get_proposal(proposal_id)
        if not proposal:
            raise ValueError(f"Proposal not found: {proposal_id}")

        proposal.status = ProposalStatus.REJECTED
        proposal.approved_by = reviewer
        proposal.approval_comments = reason
        proposal.updated_at = datetime.now(timezone.utc)
        return proposal

    def apply_proposal(self, proposal_id: str) -> dict[str, Any]:
        """Guarded application of approved change proposal."""
        proposal = self.get_proposal(proposal_id)
        if not proposal:
            raise ValueError(f"Proposal not found: {proposal_id}")

        if proposal.status != ProposalStatus.APPROVED:
            raise ValueError(f"Human approval required before applying changes (current status: {proposal.status})")

        # Guard against direct push to protected branches
        if self.is_protected_branch(proposal.target_branch):
            # Must be routed to proposed_branch, not merged directly to protected branch
            return {
                "status": "BRANCH_CREATED",
                "branch": proposal.proposed_branch,
                "message": f"Direct push to protected branch '{proposal.target_branch}' blocked by policy. Changes committed to isolated feature branch '{proposal.proposed_branch}'.",
            }

        proposal.status = ProposalStatus.APPLIED
        proposal.updated_at = datetime.now(timezone.utc)
        return {
            "status": "APPLIED",
            "branch": proposal.target_branch,
            "message": f"Changes applied to branch '{proposal.target_branch}'.",
        }


_global_proposal_manager = None


def get_proposal_manager() -> ProposalManager:
    global _global_proposal_manager
    if _global_proposal_manager is None:
        _global_proposal_manager = ProposalManager()
    return _global_proposal_manager
