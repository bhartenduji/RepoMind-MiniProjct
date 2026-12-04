import time
import shlex
import re
from copy import deepcopy
from dataclasses import replace
import asyncio
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, Any
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.core.config import get_settings
from app.db.models import WorkflowModel, RepositoryModel
from app.schemas.common import StatusEnum
from app.agents.base import AgentContext, AgentResult
from app.agents.change_planner import ChangePlannerAgent
from app.agents.repository_explorer import RepositoryExplorerAgent
from app.agents.architecture_analyst import ArchitectureAnalystAgent
from app.agents.bug_analyst import BugAnalystAgent
from app.agents.test_generator import TestGeneratorAgent
from app.agents.code_reviewer import CodeReviewerAgent
from app.agents.documentation_agent import DocumentationAgent
from app.sandbox.verifier import VerificationService
from .state import WorkflowState, WorkflowPhase

logger = get_logger("orchestration.workflow")

# Global registry of active workflows for cancellation
_active_workflows: dict[str, WorkflowState] = {}


class WorkflowOrchestrator:
    """Bounded, multi-agent state machine orchestrating end-to-end repository engineering tasks."""

    def __init__(
        self,
        workflow_id: str,
        repository_id: str,
        user_request: str,
        session: AsyncSession,
        repo_path: Optional[str] = None,
        max_steps: Optional[int] = None,
        timeout_seconds: Optional[int] = None,
    ):
        settings = get_settings()
        self.workflow_id = workflow_id
        self.repository_id = repository_id
        # Studio accepts a trailing fenced Git patch alongside the task description.
        patch = re.search(r"(?ms)^```diff[ \t]*\r?\n(?P<diff>diff --git .*?)^```[ \t]*\s*\Z", user_request)
        self.user_request = user_request[:patch.start()].rstrip() if patch else user_request
        self.review_diff = patch.group("diff") if patch else None
        self.session = session
        self.repo_path = repo_path

        self.state = WorkflowState(
            workflow_id=workflow_id,
            repository_id=repository_id,
            user_request=user_request,
            max_steps=max_steps or settings.workflow_max_steps,
            timeout_seconds=float(timeout_seconds or settings.workflow_timeout_seconds),
        )

        # Initialize agent fleet
        self.planner = ChangePlannerAgent()
        self.explorer = RepositoryExplorerAgent()
        self.arch_analyst = ArchitectureAnalystAgent()
        self.bug_analyst = BugAnalystAgent()
        self.test_generator = TestGeneratorAgent()
        self.reviewer = CodeReviewerAgent()
        self.doc_agent = DocumentationAgent()

    @classmethod
    def cancel_workflow(cls, workflow_id: str) -> bool:
        wf = _active_workflows.get(workflow_id)
        if wf:
            wf.is_cancelled = True
            wf.current_phase = WorkflowPhase.CANCELLED
            return True
        return False

    def _check_safety_bounds(self) -> None:
        if self.state.is_cancelled:
            raise asyncio.CancelledError(f"Workflow {self.workflow_id} was cancelled by user request.")

        if self.state.step_count >= self.state.max_steps:
            raise RuntimeError(f"Workflow step limit reached ({self.state.max_steps} steps). Bounding execution.")

        elapsed = time.time() - self.state.start_time
        if elapsed > self.state.timeout_seconds:
            raise TimeoutError(f"Workflow timeout exceeded ({elapsed:.1f}s > {self.state.timeout_seconds}s).")

    async def _persist_to_db(self, status: str, completed: bool = False):
        try:
            wf_model = await self.session.get(WorkflowModel, self.workflow_id)
            if wf_model:
                wf_model.status = status
                wf_model.steps_executed = self.state.step_count
                wf_model.plan = deepcopy(self.state.agent_outputs.get("change_planner", {}))
                wf_model.agent_outputs = deepcopy(self.state.agent_outputs)
                wf_model.agent_outputs["__progress__"] = {"phase": getattr(self.state.current_phase, "value", str(self.state.current_phase)), "step_count": self.state.step_count, "max_steps": self.state.max_steps, "status": status, "updated_at": datetime.now(timezone.utc).isoformat()}
                wf_model.proposed_changes = self.state.proposed_changes
                wf_model.verification_results = self.state.verification_results
                wf_model.report = self.state.final_report
                wf_model.updated_at = datetime.now(timezone.utc)
                if completed:
                    wf_model.completed_at = datetime.now(timezone.utc)
                await self.session.commit()
        except Exception as e:
            await self.session.rollback()
            logger.warning(f"Failed to persist workflow state to DB: {e}")

    async def execute(self) -> WorkflowState:
        self.state.start_time = time.time()
        _active_workflows[self.workflow_id] = self.state

        # Resolve repo_path from DB if not provided
        if not self.repo_path:
            repo = await self.session.get(RepositoryModel, self.repository_id)
            if repo and repo.path:
                self.repo_path = repo.path

        context = AgentContext(
            repository_id=self.repository_id,
            repo_path=self.repo_path,
            workflow_id=self.workflow_id,
            user_request=self.user_request,
        )

        logger.info(f"Starting workflow {self.workflow_id} for repo {self.repository_id}")
        await self._persist_to_db(StatusEnum.RUNNING.value)

        try:
            # Phase 1: PLAN
            self._check_safety_bounds()
            self.state.current_phase = WorkflowPhase.PLAN
            await self._persist_to_db(StatusEnum.RUNNING.value)
            plan_res = await self.planner.run(context)
            self.state.agent_outputs["change_planner"] = plan_res.to_dict()
            self.state.add_step(
                phase=WorkflowPhase.PLAN,
                agent_name=self.planner.name,
                status=plan_res.status,
                summary=f"Formulated {len(plan_res.data.get('phases', []))}-phase execution plan",
                details=plan_res.data,
            )
            context.previous_agent_outputs["plan"] = plan_res.data

            # Phase 2: EXPLORE
            self._check_safety_bounds()
            self.state.current_phase = WorkflowPhase.EXPLORE
            await self._persist_to_db(StatusEnum.RUNNING.value)
            explore_res = await self.explorer.run(context)
            self.state.agent_outputs["repository_explorer"] = explore_res.to_dict()
            context.target_files = explore_res.data.get("relevant_files", [])[:5]
            self.state.add_step(
                phase=WorkflowPhase.EXPLORE,
                agent_name=self.explorer.name,
                status=explore_res.status,
                summary=f"Discovered {len(context.target_files)} relevant source components",
                details=explore_res.data,
            )

            # Phase 3: RETRIEVE / CONTEXT
            self._check_safety_bounds()
            self.state.current_phase = WorkflowPhase.RETRIEVE
            await self._persist_to_db(StatusEnum.RUNNING.value)
            self.state.add_step(
                phase=WorkflowPhase.RETRIEVE,
                agent_name="knowledge_retriever",
                status="success",
                summary="Assembled repository context and target file contents",
                details={"target_files": context.target_files},
            )

            # Phase 4: ANALYZE (Bug or Architecture)
            self._check_safety_bounds()
            self.state.current_phase = WorkflowPhase.ANALYZE
            await self._persist_to_db(StatusEnum.RUNNING.value)
            is_bug_task = any(kw in self.user_request.lower() for kw in ["bug", "fix", "error", "fail", "crash"])
            if is_bug_task:
                analysis_res = await self.bug_analyst.run(context)
                agent_used = self.bug_analyst.name
            else:
                analysis_res = await self.arch_analyst.run(context)
                agent_used = self.arch_analyst.name

            self.state.agent_outputs[agent_used] = analysis_res.to_dict()
            self.state.add_step(
                phase=WorkflowPhase.ANALYZE,
                agent_name=agent_used,
                status=analysis_res.status,
                summary=f"Analysis completed with {len(analysis_res.findings)} structural findings",
                details=analysis_res.data,
            )

            # Phase 5: GENERATE (Synthesize Tests / Edits)
            self._check_safety_bounds()
            self.state.current_phase = WorkflowPhase.GENERATE
            await self._persist_to_db(StatusEnum.RUNNING.value)
            test_context = replace(context, target_files=explore_res.data.get("relevant_files", []))
            test_res = await self.test_generator.run(test_context)
            self.state.agent_outputs["test_generator"] = test_res.to_dict()
            self.state.proposed_changes = {
                "tests": test_res.data.get("generated_tests", []),
                "target_files": context.target_files,
            }
            self.state.add_step(
                phase=WorkflowPhase.GENERATE,
                agent_name=self.test_generator.name,
                status=test_res.status,
                summary=f"Synthesized test coverage for {len(test_res.data.get('generated_tests', []))} components",
                details=test_res.data,
            )

            # Phase 6: REVIEW
            self._check_safety_bounds()
            self.state.current_phase = WorkflowPhase.REVIEW
            await self._persist_to_db(StatusEnum.RUNNING.value)
            # A generated candidate test is not a source-code change. Review only
            # a real diff supplied by the caller; never manufacture an approval.
            review_context = replace(context, diff_text=self.review_diff) if self.review_diff else context
            review_res = await self.reviewer.run(review_context)
            self.state.agent_outputs["code_reviewer"] = review_res.to_dict()
            self.state.add_step(
                phase=WorkflowPhase.REVIEW,
                agent_name=self.reviewer.name,
                status=review_res.status,
                summary=f"Code review completed with recommendation: {review_res.data.get('approval_recommendation')}",
                details=review_res.data,
            )

            # Phase 7: VERIFY
            self._check_safety_bounds()
            self.state.current_phase = WorkflowPhase.VERIFY
            await self._persist_to_db(StatusEnum.RUNNING.value)
            candidates = self.state.proposed_changes["tests"]
            if not candidates:
                self.state.verification_results = {
                    "status": "SKIPPED", "tests_executed": 0, "passed": False,
                    "environment": "docker_sandbox",
                    "error_message": "No generated pytest suite to execute.",
                }
            elif self.repo_path and Path(self.repo_path).is_dir():
                # Overlay candidates only in the disposable checkout. Naming the
                # files explicitly keeps other repository tests out of this run.
                files = {test["test_path"]: test["code"] for test in candidates}
                command = shlex.join(["python", "-m", "pytest", "-v", "--color=no",
                                      "--noconftest", "-c", "/dev/null", "--rootdir=.",
                                      "--tb=short", "-rs", "--", *files])
                verification = await asyncio.to_thread(
                    VerificationService().verify_with_repair_loop,
                    workspace_path=self.repo_path,
                    test_command=command, initial_files=files,
                    max_attempts=1,
                )
                summary = verification.test_summary
                self.state.verification_results = {
                    "status": verification.status,
                    "tests_executed": summary["passed"] + summary["failed"],
                    "test_summary": summary,
                    "test_files": list(files),
                    "command": command,
                    "passed": verification.passed,
                    "environment": "docker_sandbox",
                    "output_log": verification.output_log[-4000:],
                    "error_message": verification.error_message,
                }
            else:
                self.state.verification_results = {
                    "status": "BLOCKED", "tests_executed": 0,
                    "passed": False, "environment": "docker_sandbox",
                    "error_message": "No accessible repository workspace for verification.",
                }
            self.state.add_step(
                phase=WorkflowPhase.VERIFY,
                agent_name="verification_service",
                status="success" if self.state.verification_results["passed"] else "degraded",
                summary=f"Sandbox verification status: {self.state.verification_results['status']}",
                details=self.state.verification_results,
            )

            # Phase 8: REPORT
            self._check_safety_bounds()
            self.state.current_phase = WorkflowPhase.REPORT
            await self._persist_to_db(StatusEnum.RUNNING.value)
            doc_res = await self.doc_agent.run(context)
            self.state.agent_outputs["documentation_agent"] = doc_res.to_dict()

            self.state.final_report = {
                "workflow_id": self.workflow_id,
                "repository_id": self.repository_id,
                "user_request": self.user_request,
                "status": ("COMPLETED" if self.state.verification_results["passed"]
                           and review_res.status == "success" else "REVIEW_REQUIRED"),
                "phases_executed": self.state.step_count,
                "duration_seconds": round(time.time() - self.state.start_time, 2),
                "summary": f"Engineering analysis finished for: '{self.user_request}'. Verification: {self.state.verification_results['status']}.",
                "proposed_changes": self.state.proposed_changes,
                "verification": self.state.verification_results,
            }

            self.state.current_phase = WorkflowPhase.COMPLETED
            self.state.add_step(
                phase=WorkflowPhase.COMPLETED,
                agent_name="workflow_orchestrator",
                status="success",
                summary="All engineering workflow stages concluded successfully.",
                details=self.state.final_report,
            )

            await self._persist_to_db(StatusEnum.COMPLETED.value, completed=True)
            logger.info(f"Workflow {self.workflow_id} completed successfully.")

        except asyncio.CancelledError:
            self.state.current_phase = WorkflowPhase.CANCELLED
            self.state.final_report = {"status": "CANCELLED", "reason": "User requested cancellation"}
            await self._persist_to_db(StatusEnum.CANCELLED.value, completed=True)
            logger.warning(f"Workflow {self.workflow_id} cancelled.")

        except Exception as e:
            self.state.current_phase = WorkflowPhase.FAILED
            err_msg = str(e)
            self.state.errors.append(err_msg)
            self.state.final_report = {"status": "FAILED", "error": err_msg}
            self.state.add_step(
                phase=WorkflowPhase.FAILED,
                agent_name="workflow_orchestrator",
                status="failed",
                summary=f"Workflow failed: {err_msg}",
                details={"error": err_msg},
            )
            await self._persist_to_db(StatusEnum.FAILED.value, completed=True)
            logger.exception(f"Workflow {self.workflow_id} failed: {e}")

        finally:
            _active_workflows.pop(self.workflow_id, None)

        return self.state
