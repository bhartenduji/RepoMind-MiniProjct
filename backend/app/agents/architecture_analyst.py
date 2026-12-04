from typing import Any
from app.agents.base import BaseAgent, AgentContext, AgentResult
from app.models.architecture.analyzer import ArchitectureAnalyzer


class ArchitectureAnalystAgent(BaseAgent):
    def __init__(self, analyzer: ArchitectureAnalyzer | None = None):
        super().__init__(
            name="architecture_analyst",
            description="Interprets module structure, dependency paths, circular dependencies, and high coupling.",
        )
        self.analyzer = analyzer or ArchitectureAnalyzer()

    async def execute(self, context: AgentContext) -> AgentResult:
        model_res = self.analyzer.analyze(
            repository_id=context.repository_id,
            graph_override=context.metadata.get("graph"),
        )

        findings = []
        data = model_res.result

        concerns = data.get("structural_concerns", [])
        for c in concerns:
            findings.append({
                "type": c.get("concern_type"),
                "severity": c.get("severity"),
                "description": c.get("description"),
                "affected_components": c.get("affected_components", []),
            })

        evidence = [
            {"total_modules": len(data.get("modules", []))},
            {"cycles_detected": len(data.get("circular_dependencies", []))},
            {"hotspots": len(data.get("hotspots", []))},
        ]

        has_high_concerns = any(f.get("severity") == "high" for f in findings)
        status = "degraded" if has_high_concerns else "success"

        return AgentResult(
            agent_name=self.name,
            status=status,
            findings=findings,
            evidence_references=evidence,
            data=data,
            next_recommended_action="plan_changes",
        )
