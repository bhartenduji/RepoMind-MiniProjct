from typing import Any
from app.agents.base import BaseAgent, AgentContext, AgentResult


class ChangePlannerAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="change_planner",
            description="Formulates a bounded multi-step implementation plan and coordinates verification tasks.",
        )

    async def execute(self, context: AgentContext) -> AgentResult:
        request = context.user_request or "General engineering task"
        target_files = context.target_files or ["app/main.py"]

        plan_steps = [
            {
                "phase": 1,
                "name": "Exploration & Scope Identification",
                "agent": "repository_explorer",
                "details": f"Scan repository for components related to: '{request}'",
                "targets": target_files,
            },
            {
                "phase": 2,
                "name": "Root Cause / Architectural Analysis",
                "agent": "bug_analyst" if any(w in request.lower() for w in ["fix", "bug", "error"]) else "architecture_analyst",
                "details": "Investigate defects or evaluate architectural blast radius of change.",
                "targets": target_files,
            },
            {
                "phase": 3,
                "name": "Test Generation",
                "agent": "test_generator",
                "details": "Synthesize regression and boundary tests for modified components.",
                "targets": [f"tests/test_{f.split('/')[-1]}" for f in target_files],
            },
            {
                "phase": 4,
                "name": "Sandboxed Execution & Verification",
                "agent": "verification_service",
                "details": "Execute generated and existing test suites inside an isolated container sandbox.",
                "targets": target_files,
            },
            {
                "phase": 5,
                "name": "Code Review & Change Proposal",
                "agent": "code_reviewer",
                "details": "Review proposed edits for risk, style, and correctness, generating proposal for human approval.",
                "targets": target_files,
            },
        ]

        findings = [
            {"plan_phase": s["phase"], "name": s["name"], "agent": s["agent"]}
            for s in plan_steps
        ]

        evidence = [
            {"total_phases": len(plan_steps)},
            {"primary_targets": target_files},
        ]

        return AgentResult(
            agent_name=self.name,
            status="success",
            findings=findings,
            evidence_references=evidence,
            data={
                "plan_id": f"plan-{context.workflow_id or 'adhoc'}",
                "user_objective": request,
                "phases": plan_steps,
                "estimated_steps": len(plan_steps),
                "is_bounded": True,
                "max_steps_bound": 50,
            },
            next_recommended_action="explore_repository",
        )
