import re
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional, Callable
from app.sandbox.docker_sandbox import DockerSandbox, SandboxExecutionResult


@dataclass
class VerificationRunResult:
    run_id: str
    passed: bool
    status: str  # "PASSED", "FAILED", "BLOCKED", "ERROR"
    attempts_count: int
    test_summary: dict
    iterations: list[dict] = field(default_factory=list)
    output_log: str = ""
    error_message: Optional[str] = None


class VerificationService:
    """Orchestrates test execution and bounded iterative self-repair in sandboxed environments."""

    def __init__(self, sandbox: Optional[DockerSandbox] = None):
        self.sandbox = sandbox or DockerSandbox()

    def parse_pytest_output(self, stdout: str, stderr: str) -> dict:
        combined = stdout + "\n" + stderr
        # Search for pattern: "X passed, Y failed in Zs"
        passed = 0
        failed = 0
        errors = 0

        # Counts come from pytest's terminal summary. Assertion messages and
        # test names can themselves contain phrases such as "2 passed".
        last = next((line for line in reversed(combined.splitlines())
                     if re.search(r"\bin [\d.]+s\s*=*\s*$", line)), "")
        pass_match = re.search(r"(\d+)\s+passed", last)
        if pass_match:
            passed = int(pass_match.group(1))

        fail_match = re.search(r"(\d+)\s+failed", last)
        if fail_match:
            failed = int(fail_match.group(1))

        err_match = re.search(r"(\d+)\s+error", last)
        if err_match:
            errors = int(err_match.group(1))

        skipped_match = re.search(r"(\d+)\s+skipped", last)
        skipped = int(skipped_match.group(1)) if skipped_match else 0
        return {
            "cases": [{"id": match[1], "outcome": match[2].lower()}
                      for match in re.finditer(
                          r"^([^\r\n]+?::[^\r\n]+?) +(PASSED|FAILED|SKIPPED|ERROR|XFAIL|XPASS)\b",
                          combined, re.MULTILINE)],
            "skipped": skipped,
            "passed": passed,
            "failed": failed,
            "errors": errors,
            "total": passed + failed + errors + skipped,
        }

    def verify_with_repair_loop(
        self,
        workspace_path: Path | str,
        test_command: str = "pytest -v",
        initial_files: Optional[dict[str, str]] = None,
        repair_generator: Optional[Callable[[str, str, int], dict[str, str]]] = None,
        max_attempts: int = 2,
    ) -> VerificationRunResult:
        run_id = str(uuid.uuid4())
        current_files = dict(initial_files or {})
        iterations: list[dict] = []
        last_result: Optional[SandboxExecutionResult] = None

        for attempt in range(1, max_attempts + 1):
            # 1. Execute test command in sandbox
            res = self.sandbox.execute_in_sandbox(
                command=test_command,
                workspace_src=workspace_path,
                files_to_copy=current_files,
            )
            last_result = res
            summary = self.parse_pytest_output(res.stdout, res.stderr)
            passed = (res.status == "COMPLETED" and res.exit_code == 0
                      and summary["passed"] > 0 and summary["failed"] == 0
                      and summary["errors"] == 0)

            iterations.append({
                "attempt": attempt,
                "status": res.status,
                "exit_code": res.exit_code,
                "summary": summary,
                "duration_seconds": res.duration_seconds,
            })

            if res.status == "BLOCKED":
                # Do not retry if execution environment is blocked
                return VerificationRunResult(
                    run_id=run_id,
                    passed=False,
                    status="BLOCKED",
                    attempts_count=attempt,
                    test_summary=summary,
                    iterations=iterations,
                    output_log=res.stderr or res.stdout,
                    error_message=res.stderr or "Sandbox execution blocked.",
                )

            if passed:
                return VerificationRunResult(
                    run_id=run_id,
                    passed=True,
                    status="PASSED",
                    attempts_count=attempt,
                    test_summary=summary,
                    iterations=iterations,
                    output_log=res.stdout,
                )

            # If failed and attempts remain, trigger bounded repair
            if attempt < max_attempts and repair_generator:
                failure_trace = res.stdout + "\n" + res.stderr
                repaired_files = repair_generator(failure_trace, test_command, attempt)
                if repaired_files:
                    current_files.update(repaired_files)
                else:
                    break

        final_summary = self.parse_pytest_output(last_result.stdout, last_result.stderr) if last_result else {}
        return VerificationRunResult(
            run_id=run_id,
            passed=False,
            status=("FAILED" if last_result and last_result.status == "COMPLETED"
                    else last_result.status if last_result else "FAILED"),
            attempts_count=len(iterations),
            test_summary=final_summary,
            iterations=iterations,
            output_log=(last_result.stdout + "\n" + last_result.stderr) if last_result else "",
            error_message="Verification failed after maximum repair attempts.",
        )
