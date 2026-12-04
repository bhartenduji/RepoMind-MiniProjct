import asyncio

from app.agents.base import AgentContext
from app.agents.code_reviewer import CodeReviewerAgent
from app.agents.test_generator import TestGeneratorAgent
from app.sandbox.docker_sandbox import SandboxExecutionResult
from app.sandbox.verifier import VerificationService


def test_generated_candidates_cannot_pass_without_assertions():
    result = asyncio.run(TestGeneratorAgent().execute(AgentContext(
        target_files=["service.py"], code_snippet="def answer():\n    return 42\n",
    )))
    code = result.data["primary_test_code"]
    assert "pytest.skip" in code
    assert "assert True" not in code


def test_review_requires_a_real_diff():
    result = asyncio.run(CodeReviewerAgent().execute(AgentContext()))
    assert result.data["approval_recommendation"] == "REVIEW_REQUIRED"


def test_zero_executed_tests_cannot_pass(tmp_path):
    class NoTestsSandbox:
        def execute_in_sandbox(self, **kwargs):
            return SandboxExecutionResult(
                command="python -m pytest -q", exit_code=0, stdout="1 skipped in 0.01s",
                stderr="", duration_seconds=0.01, status="COMPLETED",
                memory_limit="256m", cpu_limit=1.0, network_disabled=True,
            )

    result = VerificationService(sandbox=NoTestsSandbox()).verify_with_repair_loop(
        tmp_path, max_attempts=1,
    )
    assert not result.passed
    assert result.status == "FAILED"
