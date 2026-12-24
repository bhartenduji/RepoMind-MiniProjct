from asyncio import to_thread
from fastapi import APIRouter, HTTPException, Depends, Request
from pydantic import BaseModel, Field
from typing import Optional, Any, Literal
from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession
import uuid
import subprocess
import logging
from pathlib import Path

from app.db.engine import get_session
from app.db.models import RepositoryModel, WorkspaceResult
from app.ingestion.workspace import checkout_file, read_source_file
from app.agents.code_reviewer import CodeReviewerAgent
from app.agents.test_generator import TestGeneratorAgent
from app.agents.base import AgentContext
from app.core.config import get_settings
from app.core.repository_audit import record_repository_event
from app.api.v1.repository_preflight import _github_parts, RepositoryPreflightError
from app.api.v1.pull_request_diff import fetch_pull_request_diff, PullRequestDiffError

router = APIRouter(tags=["reviews"])
REVIEW_ENGINE_VERSION = "code_reviewer_rules_v1"
logger = logging.getLogger(__name__)


def checkout_commit(repo_path: str | None) -> str | None:
    if not repo_path:
        return None
    try:
        result = subprocess.run(
            ["git", "-C", repo_path, "rev-parse", "--verify", "HEAD"],
            capture_output=True, text=True, timeout=3, check=False,
        )
        commit = result.stdout.strip()
        return commit if result.returncode == 0 and len(commit) == 40 else None
    except (OSError, subprocess.SubprocessError):
        return None


class ReviewRequest(BaseModel):
    diff_text: str = ""
    file_path: Optional[str] = None
    repository_id: Optional[str] = None
    pull_request_number: Optional[int] = Field(default=None, gt=0)
    verification_run_id: Optional[str] = Field(default=None, max_length=36)


class GenerateTestRequest(BaseModel):
    target_file: str
    code_snippet: Optional[str] = None
    repository_id: Optional[str] = None
    target_symbol: Optional[str] = None
    behavior_cases: list[dict[str, Any]] = []


class ReviewFeedbackRequest(BaseModel):
    finding_id: str = Field(min_length=36, max_length=36)
    outcome: Literal["useful", "incorrect", "needs_context"]
async def load_checkout_source(root: Path, file: str) -> str:
    try:
        return await to_thread(read_source_file, root, file)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except OSError as exc:
        raise HTTPException(422, "The selected source file could not be read from the checkout.") from exc


@router.post("/reviews")
async def submit_review(req: ReviewRequest, request: Request,
                        session: AsyncSession = Depends(get_session)):
    repo_path = None
    indexed_commit = None
    pull_request_url = None
    repository = None
    verification_evidence = None
    if req.repository_id:
        repository = await session.get(RepositoryModel, req.repository_id)
        if not repository: raise HTTPException(404, "Repository not found")
        repo_path = repository.path
        indexed_commit = repository.last_indexed_commit
        if req.pull_request_number is not None:
            if not repository.url:
                raise HTTPException(422, "Pull request provenance requires a GitHub repository URL.")
            try:
                owner, name = _github_parts(repository.url)
            except RepositoryPreflightError as exc:
                raise HTTPException(422, "Pull request provenance requires a GitHub repository URL.") from exc
            pull_request_url = f"https://github.com/{owner}/{name}/pull/{req.pull_request_number}"
    elif req.pull_request_number is not None:
        raise HTTPException(422, "Pull request provenance requires a selected repository.")
    if req.verification_run_id:
        if not req.repository_id:
            raise HTTPException(422, "Verification evidence requires a selected repository.")
        verification = await session.get(WorkspaceResult, req.verification_run_id)
        if (not verification or verification.record_type != "verification"
                or verification.repository_id != req.repository_id):
            raise HTTPException(404, "Verification run not found for this repository.")
        payload = verification.payload or {}
        verification_evidence = {
            "run_id": verification.id,
            "status": payload.get("status", "unknown"),
            "passed": bool(payload.get("passed")),
            "attempts_count": payload.get("attempts_count", 0),
            "test_summary": {
                key: value for key, value in (payload.get("test_summary") or {}).items()
                if key in {"total", "passed", "failed", "errors", "skipped"}
                and isinstance(value, int) and not isinstance(value, bool)
            },
            "created_at": verification.created_at.isoformat() if verification.created_at else None,
        }
    source = None
    if req.file_path:
        if req.pull_request_number is not None:
            raise HTTPException(422, "Choose either a source file or a pull request diff to review.")
        if req.diff_text.strip():
            raise HTTPException(422, "Choose either a source file or a Git diff to review.")
        if not repo_path:
            raise HTTPException(404, "Repository checkout not found.")
        source = await load_checkout_source(Path(repo_path).resolve(), req.file_path)
        if not source.strip():
            raise HTTPException(422, "The selected source file is empty.")
    if req.pull_request_number is not None:
        if not req.diff_text.strip() or not repository or not repository.url:
            raise HTTPException(422, "Import the pull request diff before reviewing it.")
        try:
            current_diff = await fetch_pull_request_diff(
                repository.url, req.pull_request_number, repository.access_token,
            )
        except PullRequestDiffError as exc:
            raise HTTPException(exc.status_code, str(exc)) from exc
        if req.diff_text != current_diff:
            raise HTTPException(409, "The pull request changed after import. Import its diff again before reviewing.")
    agent = CodeReviewerAgent()
    context = AgentContext(
        diff_text=req.diff_text,
        code_snippet=source,
        target_files=[req.file_path] if req.file_path else [],
        repo_path=repo_path,
    )
    result = await agent.execute(context)
    reviewed_commit = await to_thread(checkout_commit, repo_path)
    review_mode = "source" if source is not None else "diff"
    review_id = str(uuid.uuid4())
    impact_analysis = None
    review_warnings = list(result.warnings or [])
    if req.diff_text.strip() and req.repository_id:
        try:
            from app.api.v1.intelligence import analyze_impact
            from app.schemas.intelligence import ImpactAnalysisRequest
            impact = await analyze_impact(
                ImpactAnalysisRequest(repository_id=req.repository_id, diff_text=req.diff_text), session,
            )
            impact_analysis = {"id": f"{review_id}:impact", **impact.model_dump(mode="json")}
        except Exception:
            logger.exception("Impact evidence could not be attached to review %s", review_id)
            review_warnings.append("Impact evidence could not be loaded for this review.")
    findings = [
        {**finding, "id": str(uuid.uuid4()), "provenance": {
            "engine": agent.name,
            "engine_version": REVIEW_ENGINE_VERSION,
            "review_mode": review_mode,
            "indexed_commit": indexed_commit,
            "checkout_base_commit": reviewed_commit,
            "file_path": finding.get("file"),
            "line_number": finding.get("line_number"),
            "pull_request_number": req.pull_request_number,
            "pull_request_url": pull_request_url,
            "impact_analysis_id": impact_analysis.get("id") if impact_analysis else None,
            "verification_run_id": verification_evidence.get("run_id") if verification_evidence else None,
            "verification_status": verification_evidence.get("status") if verification_evidence else None,
        }}
        for finding in result.findings
    ]
    if req.repository_id:
        # Retain only compact finding metadata and structured votes. Diffs,
        # source snippets, suggestions, and diagnostic output stay transient.
        review_record = {
            "id": review_id,
            "feedback_version": "review_feedback_v1",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "findings": [
                {
                    "id": finding["id"],
                    "file": finding.get("file"),
                    "line_number": finding.get("line_number"),
                    "severity": finding.get("severity"),
                    "category": finding.get("category"),
                    "rule_id": finding.get("rule_id"),
                }
                for finding in findings
            ],
            "feedback": [],
        }
        session.add(WorkspaceResult(
            id=review_id, record_type="review_feedback", repository_id=req.repository_id,
            payload=review_record,
        ))
        record_repository_event(session, request, req.repository_id, "review_completed", review_id)
        await session.commit()
    return {
        "id": review_id,
        "diff_text": req.diff_text,
        "file_path": req.file_path,
        "review_mode": review_mode,
        "status": result.status,
        "findings": findings,
        "impact_analysis": impact_analysis,
        "verification_evidence": verification_evidence,
        "provenance": {"engine": agent.name, "engine_version": REVIEW_ENGINE_VERSION,
                       "indexed_commit": indexed_commit, "checkout_base_commit": reviewed_commit,
                       "pull_request_number": req.pull_request_number,
                       "pull_request_url": pull_request_url,
                       "verification_run_id": verification_evidence.get("run_id") if verification_evidence else None},
        "warnings": review_warnings,
        "approval_recommendation": result.data.get("approval_recommendation", "APPROVE"),
        "patch_prediction": result.data.get("patch_prediction"),
        "risk_score": result.data.get("risk_score"),
        "risk_category": result.data.get("risk_category"),
        "evidence": result.evidence_references,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/reviews/{review_id}/feedback")
async def submit_review_feedback(
    review_id: str,
    req: ReviewFeedbackRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """Record a private, structured usefulness signal for a review finding."""
    from sqlalchemy import update

    for _ in range(3):
        record = await session.get(WorkspaceResult, review_id)
        if not record or record.record_type != "review_feedback":
            raise HTTPException(404, "Review not found.")
        payload = dict(record.payload or {})
        findings = payload.get("findings") or []
        if not any(item.get("id") == req.finding_id for item in findings):
            raise HTTPException(404, "Review finding not found.")

        actor_id = getattr(request.state, "auth_user_id", None) or "local"
        feedback = list(payload.get("feedback") or [])
        saved = {
            "finding_id": req.finding_id,
            "actor_id": actor_id,
            "outcome": req.outcome,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        prior = next((item for item in feedback
                      if item.get("finding_id") == req.finding_id and item.get("actor_id") == actor_id), None)
        if prior:
            prior.update(saved)
        else:
            feedback.append(saved)
        payload["feedback"] = feedback
        result = await session.execute(
            update(WorkspaceResult)
            .where(WorkspaceResult.id == review_id, WorkspaceResult.revision == record.revision)
            .values(payload=payload, revision=record.revision + 1,
                    updated_at=datetime.now(timezone.utc))
        )
        if result.rowcount == 1:
            record_repository_event(
                session, request, record.repository_id, "review_feedback_submitted", review_id,
            )
            await session.commit()
            return {"review_id": review_id, "finding_id": req.finding_id,
                    "outcome": req.outcome, "updated_at": saved["updated_at"]}
        await session.rollback()

    raise HTTPException(409, "Review feedback changed concurrently. Please retry.")


@router.post("/tests/generate")
async def generate_test(req: GenerateTestRequest, request: Request,
                        session: AsyncSession = Depends(get_session)):
    if not req.target_file.lower().endswith(".py"):
        raise HTTPException(422, "Test generation currently supports Python files")
    code_snippet = req.code_snippet
    repo_path = None
    if req.repository_id:
        repo = await session.get(RepositoryModel, req.repository_id)
        if not repo or not repo.path:
            raise HTTPException(404, "Repository checkout not found")
        repo_path = Path(repo.path).resolve()
        if not code_snippet:
            code_snippet = await load_checkout_source(repo_path, req.target_file)
        else:
            try:
                checkout_file(repo_path, req.target_file)
            except ValueError as exc:
                raise HTTPException(400, str(exc)) from exc
    if not code_snippet or not code_snippet.strip():
        raise HTTPException(422, "Select an existing non-empty Python source file")
    if req.target_symbol:
        import ast
        try:
            tree = ast.parse(code_snippet)
        except SyntaxError as exc:
            raise HTTPException(422, f"Source contains a syntax error: {exc}")
        if not any(isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == req.target_symbol.split('.')[-1] for node in ast.walk(tree)):
            raise HTTPException(422, "Selected function was not found in the source file")
    agent = TestGeneratorAgent()
    context = AgentContext(
        target_files=[req.target_file],
        code_snippet=code_snippet,
        target_symbols=[req.target_symbol] if req.target_symbol else [],
        metadata={"behavior_cases": req.behavior_cases},
        repo_path=str(repo_path) if repo_path else None,
    )
    result = await agent.execute(context)
    if result.status == "failed":
        raise HTTPException(422, "; ".join(result.errors))
    if req.repository_id:
        record_repository_event(session, request, req.repository_id, "tests_generated",
                                str(len(result.data.get("generated_tests") or [])))
        await session.commit()
    return {
        "coverage": result.data.get("coverage", {}),
        "test_path": result.data.get("primary_test_path"),
        "code": result.data.get("primary_test_code"),
        "primary_test_path": result.data.get("primary_test_path"),
        "primary_test_code": result.data.get("primary_test_code"),
        "generated_tests": result.data.get("generated_tests", []),
        "findings": result.findings,
    }


class CreateProposalRequest(BaseModel):
    repository_id: str
    title: str
    description: str
    diff_text: str
    target_branch: Optional[str] = "main"
    proposed_branch: Optional[str] = "feature/repomind-update"
    verification_results: Optional[dict[str, Any]] = None


class ApprovalActionRequest(BaseModel):
    reviewer: str = "human_reviewer"
    comments: Optional[str] = None


@router.post("/reviews/proposals", status_code=201)
async def create_change_proposal(req: CreateProposalRequest, request: Request,
                                 session: AsyncSession = Depends(get_session)):
    from app.reviews.proposals import get_proposal_manager
    from app.db.models import WorkspaceResult
    if not await session.get(RepositoryModel, req.repository_id):
        raise HTTPException(status_code=404, detail="Repository not found")
    proposal = get_proposal_manager().create_proposal(
        repository_id=req.repository_id, title=req.title, description=req.description,
        diff_text=req.diff_text, target_branch=req.target_branch or "main",
        proposed_branch=req.proposed_branch or "feature/repomind-update",
        verification_results=req.verification_results,
    )
    proposal.created_by_user_id = getattr(request.state, "auth_user_id", None)
    payload = proposal.model_dump(mode="json")
    session.add(WorkspaceResult(id=proposal.proposal_id, record_type="proposal",
                                repository_id=req.repository_id, payload=payload))
    record_repository_event(session, request, req.repository_id, "proposal_created", proposal.proposal_id)
    await session.commit()
    return payload


@router.get("/reviews/proposals/{proposal_id}")
async def get_change_proposal(proposal_id: str, session: AsyncSession = Depends(get_session)):
    from app.db.models import WorkspaceResult
    record = await session.get(WorkspaceResult, proposal_id)
    if not record or record.record_type != "proposal":
        raise HTTPException(status_code=404, detail="Proposal not found")
    return record.payload


async def _record_proposal_decision(proposal_id: str, req: ApprovalActionRequest,
                                    decision: str, request: Request, session: AsyncSession):
    from sqlalchemy import update
    from app.db.models import WorkspaceResult
    from app.reviews.proposals import ChangeProposal, ProposalStatus
    from app.api.v1.auth import current_session
    settings = get_settings()
    identity = await current_session(request, session) if settings.auth_required else None
    if settings.auth_required and not identity:
        raise HTTPException(status_code=401, detail="Sign in to record a proposal decision")
    record = await session.get(WorkspaceResult, proposal_id)
    if not record or record.record_type != "proposal":
        raise HTTPException(status_code=404, detail="Proposal not found")
    if settings.auth_required:
        from sqlalchemy import select
        from app.db.auth_models import AuthUser, RepositoryShare, TeamMember

        actor = await session.scalar(select(AuthUser).where(AuthUser.email == identity.email))
        repo = await session.get(RepositoryModel, record.repository_id)
        if not actor or not repo:
            raise HTTPException(status_code=404, detail="Proposal not found")
        if repo.owner_user_id != actor.id:
            lead_share = await session.scalar(
                select(TeamMember.id).join(
                    RepositoryShare, RepositoryShare.team_id == TeamMember.team_id
                ).where(
                    RepositoryShare.repository_id == record.repository_id,
                    RepositoryShare.permission == "editor",
                    TeamMember.user_id == actor.id,
                    TeamMember.role == "team_lead",
                ).limit(1)
            )
            approved_lead = actor.role in {"team_lead", "admin"} or actor.id == settings.auth_bootstrap_admin_id
            if not lead_share or not approved_lead:
                raise HTTPException(
                    status_code=403,
                    detail="Only the repository owner or a team lead with edit access can decide a proposal.",
                )
    proposal = ChangeProposal.model_validate(record.payload)
    if proposal.status != ProposalStatus.PENDING_REVIEW:
        raise HTTPException(status_code=409, detail=f"Proposal already has status {proposal.status}")
    proposal.status = ProposalStatus.APPROVED if decision == "approve" else ProposalStatus.REJECTED
    proposal.approved_by = identity.email if identity else req.reviewer
    proposal.approval_comments = req.comments
    proposal.decision_actor_id = actor.id if settings.auth_required else None
    proposal.updated_at = datetime.now(timezone.utc)
    payload = proposal.model_dump(mode="json")
    result = await session.execute(update(WorkspaceResult)
        .where(WorkspaceResult.id == proposal_id, WorkspaceResult.revision == record.revision)
        .values(payload=payload, revision=record.revision + 1, updated_at=datetime.now(timezone.utc)))
    if result.rowcount != 1:
        await session.rollback()
        raise HTTPException(status_code=409, detail="Proposal changed while the decision was being saved")
    record_repository_event(session, request, record.repository_id,
                            "proposal_approved" if decision == "approve" else "proposal_rejected",
                            proposal_id)
    await session.commit()
    return payload


@router.post("/reviews/proposals/{proposal_id}/approve")
async def approve_change_proposal(proposal_id: str, req: ApprovalActionRequest, request: Request,
                                  session: AsyncSession = Depends(get_session)):
    return await _record_proposal_decision(proposal_id, req, "approve", request, session)


@router.post("/reviews/proposals/{proposal_id}/reject")
async def reject_change_proposal(proposal_id: str, req: ApprovalActionRequest, request: Request,
                                 session: AsyncSession = Depends(get_session)):
    return await _record_proposal_decision(proposal_id, req, "reject", request, session)
