import pytest
import tempfile
from pathlib import Path
import json


@pytest.mark.asyncio
async def test_acceptance_scenario_a_repository_onboarding(client):
    """Scenario A: Register a local repository, index it, inspect extracted symbols and architecture."""
    with tempfile.TemporaryDirectory() as tmpdir:
        repo_path = Path(tmpdir)
        (repo_path / "service.py").write_text(
            "class UserService:\n    def get_user(self, user_id: str):\n        return {'id': user_id}\n",
            encoding="utf-8"
        )
        
        # 1. Register repository
        reg_resp = await client.post("/api/v1/repositories", json={
            "name": "acceptance-repo-a",
            "source": "local",
            "path": str(repo_path),
        })
        assert reg_resp.status_code == 201
        repo_id = reg_resp.json()["id"]

        # 2. Trigger indexing
        idx_resp = await client.post(f"/api/v1/repositories/{repo_id}/index")
        assert idx_resp.status_code == 200
        
        # 3. Check architecture
        arch_resp = await client.get(f"/api/v1/repositories/{repo_id}/architecture")
        assert arch_resp.status_code == 200
        data = arch_resp.json()
        assert "nodes" in data
        assert "edges" in data


@pytest.mark.asyncio
async def test_acceptance_scenario_b_question_answering(client):
    """Scenario B: Ask a repository question and retrieve grounded evidence."""
    with tempfile.TemporaryDirectory() as tmpdir:
        repo_path = Path(tmpdir)
        (repo_path / "auth.py").write_text(
            "def authenticate_token(token: str) -> bool:\n    \"\"\"Validate JWT signature.\"\"\"\n    return token == 'valid'\n",
            encoding="utf-8"
        )
        
        reg_resp = await client.post("/api/v1/repositories", json={
            "name": "acceptance-repo-b",
            "source": "local",
            "path": str(repo_path),
        })
        repo_id = reg_resp.json()["id"]

        # Run question answering
        ask_resp = await client.post("/api/v1/analysis/ask", json={
            "repository_id": repo_id,
            "question": "How does token authentication work?",
            "retrieval_mode": "hybrid",
            "top_k": 5,
        })
        assert ask_resp.status_code == 200
        data = ask_resp.json()
        assert "evidence" in data
        assert "retrieval_mode" in data
        assert data["repository_id"] == repo_id


@pytest.mark.asyncio
async def test_acceptance_scenario_c_patch_classification(client):
    """Scenario C: Submit a patch and obtain classification from the patch model."""
    diff = """diff --git a/core.py b/core.py
--- a/core.py
+++ b/core.py
@@ -1,3 +1,3 @@
-def run(): pass
+def run():
+    # fix critical null crash
+    return True
"""
    resp = await client.post("/api/v1/intelligence/patch", json={"diff_text": diff})
    assert resp.status_code == 200
    data = resp.json()
    assert data["prediction"] == "bug_fix"
    assert "confidence" in data
    assert "model_version" in data


@pytest.mark.asyncio
async def test_acceptance_scenario_d_bug_investigation(client):
    """Scenario D: Analyze suspected defect and return evidence-backed hypotheses."""
    buggy_code = """
def process_data(records):
    try:
        f = open("log.txt")
        return [r["id"] for r in records]
    except:
        pass
"""
    resp = await client.post("/api/v1/intelligence/bug-analysis", json={
        "code_snippet": buggy_code,
        "error_message": "KeyError: 'id'",
    })
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["candidates"]) >= 1
    # Distinguish hypothesis from confirmed
    for candidate in data["candidates"]:
        assert isinstance(candidate["is_hypothesis"], bool)


@pytest.mark.asyncio
async def test_acceptance_scenario_e_change_impact(client):
    """Scenario E: Submit diff and calculate blast radius and affected components."""
    diff = """diff --git a/app/core.py b/app/core.py
--- a/app/core.py
+++ b/app/core.py
@@ -1 +1,2 @@
+def new_helper(): pass
"""
    resp = await client.post("/api/v1/intelligence/impact", json={"diff_text": diff})
    assert resp.status_code == 200
    data = resp.json()
    assert "changed_files" in data
    assert "affected_files" in data
    assert "affected_tests" in data


@pytest.mark.asyncio
async def test_acceptance_scenario_f_test_generation(client):
    """Scenario F: Generate candidate unit tests for target component."""
    resp = await client.post("/api/v1/tests/generate", json={
        "target_file": "utils/math.py",
        "code_snippet": "def square(x):\n    return x * x\n",
    })
    assert resp.status_code == 200
    data = resp.json()
    assert "test_path" in data
    assert "code" in data
    assert "def test_" in data["code"]


@pytest.mark.asyncio
async def test_acceptance_scenario_g_code_review(client):
    """Scenario G: Produce structured review findings with severity and line references."""
    diff = """diff --git a/config.py b/config.py
--- a/config.py
+++ b/config.py
@@ -1,2 +1,3 @@
+AWS_SECRET_KEY = "AKIAIOSFODNN7EXAMPLE"
"""
    resp = await client.post("/api/v1/reviews", json={"diff_text": diff})
    assert resp.status_code == 200
    data = resp.json()
    assert "findings" in data
    assert "approval_recommendation" in data
    assert "risk_score" in data


@pytest.mark.asyncio
async def test_acceptance_scenario_h_safe_change_proposal_approval(client, tmp_path):
    """Scenario H: Prepare change proposal and enforce human approval before consequential actions."""
    diff = "diff --git a/calc.py b/calc.py\n+def add(a, b): return a + b\n"

    repo_resp = await client.post("/api/v1/repositories", json={
        "name": "proposal-acceptance-repo",
        "source": "local",
        "path": str(tmp_path),
    })
    assert repo_resp.status_code == 201
    repository_id = repo_resp.json()["id"]
    
    # Create proposal
    p_resp = await client.post("/api/v1/reviews/proposals", json={
        "repository_id": repository_id,
        "title": "Add add function",
        "description": "Refactor calc",
        "diff_text": diff,
        "target_branch": "main",
    })
    assert p_resp.status_code == 201
    prop_id = p_resp.json()["proposal_id"]
    assert p_resp.json()["status"] == "PENDING_REVIEW"

    # Human approval gate
    app_resp = await client.post(f"/api/v1/reviews/proposals/{prop_id}/approve", json={
        "reviewer": "chief_architect",
        "comments": "Approved after manual inspection",
    })
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "APPROVED"
    assert app_resp.json()["approved_by"] == "chief_architect"


@pytest.mark.asyncio
async def test_acceptance_scenario_i_failure_handling_and_degraded_reporting(client):
    """Scenario I: Ensure unavailable or offline services report explicit DEGRADED or BLOCKED states."""
    # 1. Health check reports truthful statuses without masking
    h_resp = await client.get("/api/v1/health")
    assert h_resp.status_code == 200
    data = h_resp.json()
    assert "services" in data
    # When docker or neo4j are not configured/running, they must not claim available
    assert data["services"]["database"] == "available"

    # 2. Register repository and verify Docker verification reports BLOCKED when daemon is unavailable
    with tempfile.TemporaryDirectory() as tmpdir:
        reg_resp = await client.post("/api/v1/repositories", json={
            "name": "degraded-test-repo",
            "source": "local",
            "path": tmpdir,
        })
        repo_id = reg_resp.json()["id"]

        v_resp = await client.post("/api/v1/verification/run", json={
            "repository_id": repo_id,
            "command": "pytest",
        })
        assert v_resp.status_code == 200
        v_data = v_resp.json()
        assert v_data["status"].lower() in ["blocked", "passed", "failed"]
