import pytest
import tempfile
from pathlib import Path

from app.sandbox.docker_sandbox import DockerSandbox
from app.sandbox.verifier import VerificationService
from app.reviews.proposals import ProposalManager, ProposalStatus, get_proposal_manager


@pytest.fixture
def sample_workspace():
    with tempfile.TemporaryDirectory() as tmpdir:
        p = Path(tmpdir)
        (p / "math_mod.py").write_text("def add(a, b): return a + b\n", encoding="utf-8")
        yield p


def test_docker_sandbox_command_allowlist():
    sandbox = DockerSandbox(enabled=False)

    # Disallowed commands
    bad_res1 = sandbox.execute_in_sandbox("rm -rf /", ".")
    assert bad_res1.status == "COMMAND_NOT_ALLOWED"

    bad_res2 = sandbox.execute_in_sandbox("curl http://example.com", ".")
    assert bad_res2.status == "COMMAND_NOT_ALLOWED"

    # Allowlisted commands validation
    assert sandbox.validate_command("pytest")
    assert sandbox.validate_command("pytest -v")
    assert sandbox.validate_command("python -m unittest discover")
    assert sandbox.validate_command("ruff check .")


def test_docker_sandbox_daemon_blocked_fallback(sample_workspace):
    # When Docker is disabled, it must report BLOCKED rather than fabricating passes
    sandbox = DockerSandbox(enabled=False)
    res = sandbox.execute_in_sandbox("pytest", sample_workspace)

    assert res.status == "BLOCKED"
    assert res.exit_code != 0
    assert "BLOCKED" in res.stderr


def test_verifier_service_pytest_parsing():
    verifier = VerificationService()

    sample_output = """
============================= test session starts ==============================
collected 5 items
test_app.py ....F                                                        [100%]
=================================== FAILURES ===================================
=========================== short test summary info ============================
FAILED test_app.py::test_fail - AssertionError: assert False
========================= 1 failed, 4 passed in 0.25s ==========================
"""
    parsed = verifier.parse_pytest_output(sample_output, "")
    assert parsed["passed"] == 4
    assert parsed["failed"] == 1
    assert parsed["total"] == 5


def test_verifier_repair_loop_bounded(sample_workspace):
    sandbox = DockerSandbox(enabled=False)
    verifier = VerificationService(sandbox=sandbox)

    # When blocked, it terminates cleanly without infinite loop
    run_res = verifier.verify_with_repair_loop(
        workspace_path=sample_workspace,
        test_command="pytest",
        max_attempts=2,
    )
    assert run_res.status == "BLOCKED"
    assert run_res.attempts_count == 1


def test_runner_packet_contains_generated_suite_and_keeps_checkout_intact(sample_workspace):
    from io import BytesIO
    from zipfile import ZipFile
    from app.sandbox.socket_runner import pack_workspace

    tests = sample_workspace / "tests"
    tests.mkdir()
    existing = tests / "test_math.py"
    existing.write_text("original")
    (sample_workspace / ".env").write_text("private")
    packet = pack_workspace(sample_workspace, "python -m pytest -v tests/test_math.py",
                            {"tests/test_math.py": "generated"})
    with ZipFile(BytesIO(packet)) as archive:
        assert archive.read("src/tests/test_math.py") == b"generated"
        assert "src/math_mod.py" in archive.namelist()
        assert "src/.env" not in archive.namelist()
    assert existing.read_text() == "original"


def test_verbose_pytest_reports_individual_outcomes():
    log = """tests/test_auth.py::test_valid PASSED [ 33%]
tests/test_auth.py::test_missing SKIPPED (requires fixtures) [ 66%]
tests/test_auth.py::test_invalid FAILED [100%]
AssertionError: expected 99 passed
================ 1 failed, 1 passed, 1 skipped in 0.01s ================
"""
    result = VerificationService().parse_pytest_output(log, "")
    assert [case["outcome"] for case in result["cases"]] == ["passed", "skipped", "failed"]
    assert result["passed"] == result["failed"] == result["skipped"] == 1


def test_proposal_manager_lifecycle():
    pm = ProposalManager()

    # 1. Create proposal
    diff = """diff --git a/app.py b/app.py
--- a/app.py
+++ b/app.py
@@ -1 +1 @@
-old = 1
+new = 2
"""
    proposal = pm.create_proposal(
        repository_id="repo-123",
        title="Upgrade logic",
        description="Improves logic",
        diff_text=diff,
        target_branch="main",
        proposed_branch="feature/update",
    )

    assert proposal.status == ProposalStatus.PENDING_REVIEW
    assert proposal.risk_category in ("LOW", "MEDIUM", "HIGH", "CRITICAL")

    # 2. Rejection path
    pm.reject_proposal(proposal.proposal_id, reviewer="lead_engineer", reason="Need unit tests")
    assert proposal.status == ProposalStatus.REJECTED

    # 3. Create fresh proposal for approval path
    prop2 = pm.create_proposal(
        repository_id="repo-123",
        title="Fix defect",
        description="Fixes issue",
        diff_text=diff,
        target_branch="main",
        proposed_branch="feature/fix",
    )

    # Cannot apply before approval
    with pytest.raises(ValueError, match="Human approval required"):
        pm.apply_proposal(prop2.proposal_id)

    # Approve
    pm.approve_proposal(prop2.proposal_id, reviewer="lead_engineer", comments="LGTM")
    assert prop2.status == ProposalStatus.APPROVED
    assert prop2.approved_by == "lead_engineer"

    # 4. Guard against direct push to protected branch
    apply_res = pm.apply_proposal(prop2.proposal_id)
    assert apply_res["status"] == "BRANCH_CREATED"
    assert "Direct push to protected branch" in apply_res["message"]


@pytest.mark.asyncio
async def test_review_and_proposal_endpoints(client, sample_workspace):
    # Register repo
    r_resp = await client.post("/api/v1/repositories", json={
        "name": "review-api-repo",
        "source": "local",
        "path": str(sample_workspace),
    })
    repo_id = r_resp.json()["id"]

    # 1. Trigger code review
    diff = """diff --git a/app.py b/app.py
--- a/app.py
+++ b/app.py
@@ -1 +1 @@
+x = 1
"""
    rev_resp = await client.post("/api/v1/reviews", json={
        "repository_id": repo_id,
        "diff_text": diff,
    })
    assert rev_resp.status_code == 200
    assert "risk_score" in rev_resp.json()

    # 2. Generate tests
    gen_resp = await client.post("/api/v1/tests/generate", json={
        "repository_id": repo_id,
        "target_file": "math_mod.py",
    })
    assert gen_resp.status_code == 200
    assert "test_path" in gen_resp.json()

    # 3. Create proposal
    prop_resp = await client.post("/api/v1/reviews/proposals", json={
        "repository_id": repo_id,
        "title": "PR 101",
        "description": "Refactor math",
        "diff_text": diff,
    })
    assert prop_resp.status_code == 201
    prop_id = prop_resp.json()["proposal_id"]

    # 4. Approve proposal
    app_resp = await client.post(f"/api/v1/reviews/proposals/{prop_id}/approve", json={
        "reviewer": "qa_team",
        "comments": "Verified and approved",
    })
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "APPROVED"

    # 5. Verification run endpoint
    v_resp = await client.post("/api/v1/verification/run", json={
        "repository_id": repo_id,
        "command": "pytest",
    })
    assert v_resp.status_code == 200
    run_id = v_resp.json()["run_id"]

    # Get verification run
    get_v = await client.get(f"/api/v1/verification/{run_id}")
    assert get_v.status_code == 200
    assert get_v.json()["run_id"] == run_id
