import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass
class AgentContext:
    repository_id: str = "standalone"
    repo_path: Optional[str] = None
    workflow_id: Optional[str] = None
    user_request: str = ""
    target_files: list[str] = field(default_factory=list)
    target_symbols: list[str] = field(default_factory=list)
    diff_text: Optional[str] = None
    code_snippet: Optional[str] = None
    error_message: Optional[str] = None
    test_failures: list[str] = field(default_factory=list)
    previous_agent_outputs: dict[str, Any] = field(default_factory=dict)
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class AgentResult:
    agent_name: str
    status: str  # "success", "failed", "degraded", "skipped"
    execution_time_ms: float = 0.0
    findings: list[dict[str, Any]] = field(default_factory=list)
    evidence_references: list[dict[str, Any]] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    data: dict[str, Any] = field(default_factory=dict)
    next_recommended_action: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "agent_name": self.agent_name,
            "status": self.status,
            "execution_time_ms": round(self.execution_time_ms, 2),
            "findings": self.findings,
            "evidence_references": self.evidence_references,
            "errors": self.errors,
            "warnings": self.warnings,
            "data": self.data,
            "next_recommended_action": self.next_recommended_action,
        }


class BaseAgent(ABC):
    def __init__(self, name: str, description: str):
        self.name = name
        self.description = description

    async def run(self, context: AgentContext) -> AgentResult:
        start_time = time.perf_counter()
        try:
            result = await self.execute(context)
            elapsed = (time.perf_counter() - start_time) * 1000.0
            result.execution_time_ms = elapsed
            return result
        except Exception as e:
            elapsed = (time.perf_counter() - start_time) * 1000.0
            return AgentResult(
                agent_name=self.name,
                status="failed",
                execution_time_ms=elapsed,
                errors=[str(e)],
                next_recommended_action="diagnose_agent_failure",
            )

    @abstractmethod
    async def execute(self, context: AgentContext) -> AgentResult:
        pass
