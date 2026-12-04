from pathlib import Path
from typing import Any
from app.agents.base import BaseAgent, AgentContext, AgentResult
from app.models.bug_analysis.analyzer import BugAnalyzer


class BugAnalystAgent(BaseAgent):
    def __init__(self, analyzer: BugAnalyzer | None = None):
        super().__init__(
            name="bug_analyst",
            description="Evaluates candidate bugs, correlates stack traces and tests, and proposes root causes strictly flagged as hypotheses.",
        )
        self.analyzer = analyzer or BugAnalyzer()

    async def execute(self, context: AgentContext) -> AgentResult:
        code_to_analyze = context.code_snippet or ""

        # If code_snippet is empty but target_files are specified and exist, read the first target file
        if not code_to_analyze and context.repo_path and context.target_files:
            target_path = Path(context.repo_path) / context.target_files[0]
            if target_path.exists() and target_path.is_file():
                try:
                    code_to_analyze = target_path.read_text(encoding="utf-8", errors="ignore")
                except Exception:
                    pass

        model_res = self.analyzer.analyze(
            code_snippet=code_to_analyze,
            function_context=context.metadata.get("function_context"),
            error_message=context.error_message,
            test_failures=context.test_failures,
        )

        candidates = model_res.result.get("candidates", [])
        verification_steps = model_res.result.get("recommended_verification", [])

        findings = []
        for c in candidates:
            findings.append({
                "location": c.get("location"),
                "description": c.get("description"),
                "severity": c.get("severity"),
                "confidence": c.get("confidence"),
                "is_hypothesis": c.get("is_hypothesis", True),  # Strictly flagged as hypothesis or confirmed
                "evidence": c.get("evidence", []),
                "rule_id": c.get("rule_id", ""),
            })

        evidence = [
            {"candidate_bugs_count": len(candidates)},
            {"correlated_with_error_msg": bool(context.error_message)},
            {"test_failures_count": len(context.test_failures)},
        ]

        return AgentResult(
            agent_name=self.name,
            status="success",
            findings=findings,
            evidence_references=evidence,
            data={
                "candidates": candidates,
                "recommended_verification": verification_steps,
                "root_cause_hypothesis": candidates[0]["description"] if candidates else "No immediate static defect identified",
            },
            next_recommended_action="generate_tests" if candidates else "review_code",
        )
