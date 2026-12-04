from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional


class WorkflowPhase(str, Enum):
    INIT = "init"
    PLAN = "plan"
    EXPLORE = "explore"
    RETRIEVE = "retrieve"
    ANALYZE = "analyze"
    GENERATE = "generate"
    REVIEW = "review"
    VERIFY = "verify"
    REPORT = "report"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


@dataclass
class WorkflowStepLog:
    step_number: int
    phase: WorkflowPhase
    agent_name: str
    status: str
    summary: str
    timestamp: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    details: dict[str, Any] = field(default_factory=dict)


@dataclass
class WorkflowState:
    workflow_id: str
    repository_id: str
    user_request: str
    current_phase: WorkflowPhase = WorkflowPhase.INIT
    step_count: int = 0
    max_steps: int = 50
    start_time: float = 0.0
    timeout_seconds: float = 300.0
    step_logs: list[WorkflowStepLog] = field(default_factory=list)
    agent_outputs: dict[str, Any] = field(default_factory=dict)
    proposed_changes: dict[str, Any] = field(default_factory=dict)
    verification_results: dict[str, Any] = field(default_factory=dict)
    final_report: dict[str, Any] = field(default_factory=dict)
    is_cancelled: bool = False
    errors: list[str] = field(default_factory=list)

    def add_step(
        self,
        phase: WorkflowPhase,
        agent_name: str,
        status: str,
        summary: str,
        details: Optional[dict[str, Any]] = None,
    ) -> WorkflowStepLog:
        self.step_count += 1
        log = WorkflowStepLog(
            step_number=self.step_count,
            phase=phase,
            agent_name=agent_name,
            status=status,
            summary=summary,
            details=details or {},
        )
        self.step_logs.append(log)
        return log
