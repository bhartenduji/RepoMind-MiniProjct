import asyncio
import subprocess
import pytest
import networkx as nx
from app.ingestion.workspace import read_workspace
from app.agents.code_reviewer import CodeReviewerAgent
from app.agents.base import AgentContext
from app.models.impact_prediction.analyzer import ImpactAnalyzer

@pytest.fixture
def checkout(tmp_path):
    def git(*args):
        subprocess.run(["git", "-C", str(tmp_path), *args], check=True, capture_output=True)
    git("init")
    (tmp_path / "service.py").write_text("def answer():\n    return 1\n")
    git("add", ".")
    git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "initial")
    return tmp_path, git

def test_working_staged_and_untracked_are_separate(checkout):
    root, git = checkout
    (root / "service.py").write_text("def answer():\n    return 2\n")
    git("add", "service.py")
    (root / "service.py").write_text("def answer():\n    return 3\n")
    (root / "new.py").write_text("value = 4\n")
    working = read_workspace(root)
    assert "+    return 3" in working["diff"]
    assert "b/new.py" in working["diff"]
    staged = read_workspace(root, mode="staged")
    assert "+    return 2" in staged["diff"]
    assert "b/new.py" not in staged["diff"]
    selected = read_workspace(root, "service.py", kind="source")
    assert "return 3" in selected["content"]
    assert "new.py" not in selected["diff"]

def test_clean_checkout_has_no_fake_diff(checkout):
    assert read_workspace(checkout[0])["diff"] == ""


@pytest.mark.asyncio
async def test_review_reads_clean_checkout_file_without_a_diff(client, checkout):
    root, git = checkout
    (root / "service.py").write_text("def answer():\n    try:\n        return 1\n    except:\n        return 0\n")
    git("add", "service.py")
    git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "update service")
    created = await client.post("/api/v1/repositories", json={
        "name": "clean source review", "source": "local", "path": str(root),
    })
    repo_id = created.json()["id"]
    assert read_workspace(root, "service.py")["diff"] == ""

    response = await client.post("/api/v1/reviews", json={
        "repository_id": repo_id, "file_path": "service.py",
    })
    assert response.status_code == 200
    review = response.json()
    assert review["review_mode"] == "source"
    assert review["risk_score"] is None
    assert any(item["title"] == "Bare except clause" and item["line_number"] == 4 for item in review["findings"])
    finding = next(item for item in review["findings"] if item["title"] == "Bare except clause")
    assert finding["provenance"]["file_path"] == "service.py"
    assert finding["provenance"]["line_number"] == 4
    assert finding["provenance"]["checkout_base_commit"] == subprocess.run(
        ["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True, check=True,
    ).stdout.strip()
    assert finding["provenance"]["engine_version"] == "code_reviewer_rules_v1"

    escaped = await client.post("/api/v1/reviews", json={"repository_id": repo_id, "file_path": "../outside.py"})
    assert escaped.status_code == 400


@pytest.mark.asyncio
async def test_pull_request_review_keeps_source_link_in_finding_provenance(client, checkout, monkeypatch):
    from app.db.engine import get_session_factory
    from app.db.models import WorkspaceResult
    from app.schemas.intelligence import ImpactAnalysisResponse

    root, _ = checkout
    created = await client.post("/api/v1/repositories", json={
        "name": "PR provenance fixture", "source": "local", "path": str(root),
        "url": "https://github.com/example/project.git",
    })
    assert created.status_code == 201
    repo_id = created.json()["id"]
    diff = """diff --git a/auth.py b/auth.py
--- a/auth.py
+++ b/auth.py
@@ -1,0 +1,1 @@
+jwt.decode(token, options={\"verify_signature\": False})
"""
    async def current_pr_diff(url, number, token):
        assert url == "https://github.com/example/project.git"
        assert number == 27
        assert token is None
        return diff

    monkeypatch.setattr("app.api.v1.reviews.fetch_pull_request_diff", current_pr_diff)
    async def impact_for_review(request, session):
        assert request.repository_id == repo_id
        return ImpactAnalysisResponse(
            model_name="impact_prediction", model_version="test", status="success",
            impact_summary="one downstream file and one test are linked",
            affected_files=[{"path": "service.py", "relationship_type": "IMPORTS", "distance": 1}],
            affected_tests=["tests/test_auth.py"],
        )

    monkeypatch.setattr("app.api.v1.intelligence.analyze_impact", impact_for_review)
    async with get_session_factory()() as session:
        session.add(WorkspaceResult(
            id="verify-linked-1", record_type="verification", repository_id=repo_id,
            payload={"run_id": "verify-linked-1", "repository_id": repo_id,
                     "status": "PASSED", "passed": True, "attempts_count": 1,
                     "test_summary": {"passed": 39, "failed": 0,
                                      "cases": [{"id": "internal/private/test_auth.py::test_case"}]}},
        ))
        await session.commit()

    run_list = await client.get(f"/api/v1/verification/repositories/{repo_id}/runs")
    assert run_list.status_code == 200
    assert run_list.json()[0]["id"] == "verify-linked-1"
    assert run_list.json()[0]["test_summary"] == {"passed": 39, "failed": 0}
    response = await client.post("/api/v1/reviews", json={
        "repository_id": repo_id, "diff_text": diff, "pull_request_number": 27,
        "verification_run_id": "verify-linked-1",
    })
    assert response.status_code == 200
    review = response.json()
    assert review["provenance"]["pull_request_number"] == 27
    assert review["provenance"]["pull_request_url"] == "https://github.com/example/project/pull/27"
    assert review["findings"]
    assert review["findings"][0]["provenance"]["pull_request_url"] == review["provenance"]["pull_request_url"]
    assert review["impact_analysis"]["id"] == f"{review['id']}:impact"
    assert review["impact_analysis"]["affected_tests"] == ["tests/test_auth.py"]
    assert review["verification_evidence"]["run_id"] == "verify-linked-1"
    assert review["verification_evidence"]["status"] == "PASSED"
    assert review["verification_evidence"]["test_summary"] == {"passed": 39, "failed": 0}
    assert review["findings"][0]["provenance"]["impact_analysis_id"] == review["impact_analysis"]["id"]
    assert review["findings"][0]["provenance"]["verification_run_id"] == "verify-linked-1"

    separate_repo = await client.post("/api/v1/repositories", json={
        "name": "another review fixture", "source": "local", "path": str(root),
    })
    cross_repository = await client.post("/api/v1/reviews", json={
        "repository_id": separate_repo.json()["id"], "diff_text": diff,
        "verification_run_id": "verify-linked-1",
    })
    assert cross_repository.status_code == 404


@pytest.mark.asyncio
async def test_pull_request_review_rejects_diff_that_no_longer_matches_github(client, checkout, monkeypatch):
    root, _ = checkout
    created = await client.post("/api/v1/repositories", json={
        "name": "changed PR fixture", "source": "local", "path": str(root),
        "url": "https://github.com/example/project",
    })
    assert created.status_code == 201

    async def current_pr_diff(url, number, token):
        return "diff --git a/a.py b/a.py\n+current\n"

    monkeypatch.setattr("app.api.v1.reviews.fetch_pull_request_diff", current_pr_diff)
    response = await client.post("/api/v1/reviews", json={
        "repository_id": created.json()["id"], "diff_text": "diff --git a/a.py b/a.py\n+stale\n",
        "pull_request_number": 4,
    })
    assert response.status_code == 409


@pytest.mark.asyncio
async def test_pull_request_review_rejects_non_github_repository(client, checkout):
    root, _ = checkout
    created = await client.post("/api/v1/repositories", json={
        "name": "local review fixture", "source": "local", "path": str(root),
    })
    assert created.status_code == 201
    response = await client.post("/api/v1/reviews", json={
        "repository_id": created.json()["id"], "diff_text": "diff --git a/a b/a\n",
        "pull_request_number": 3,
    })
    assert response.status_code == 422

def test_path_escape_is_rejected(checkout):
    with pytest.raises(ValueError, match="inside"):
        read_workspace(checkout[0], "../outside.py")

def test_parent_repository_is_not_used(checkout):
    child = checkout[0] / "child"
    child.mkdir()
    (child / "x.py").write_text("x = 1")
    result = read_workspace(child, kind="source")
    assert not result["is_git"]
    assert result["diff"] == ""
    assert result["content"] == "x = 1"

@pytest.mark.parametrize("code", ['jwt.decode(token, options={"verify_signature": False})', "jwt.decode(token, verify_signature=False)", "jwt.decode(token, options={'verify_exp': False})"])
def test_review_rejects_disabled_jwt_verification(code):
    diff = "--- a/auth.py\n+++ b/auth.py\n@@ -0,0 +1 @@\n+" + code
    result = asyncio.run(CodeReviewerAgent().execute(AgentContext(diff_text=diff)))
    assert result.data["approval_recommendation"] == "REJECT"
    assert result.findings[0]["line_number"] == 1

def test_review_allows_enabled_verification():
    diff = '--- a/auth.py\n+++ b/auth.py\n@@ -0,0 +1 @@\n+jwt.decode(token, options={"verify_signature": True})'
    result = asyncio.run(CodeReviewerAgent().execute(AgentContext(diff_text=diff)))
    assert not result.findings

def test_impact_traverses_importers_not_containment():
    graph = nx.MultiDiGraph()
    for path in ["core.py", "service.py", "api.py", "unrelated.py"]:
        graph.add_node(path, label="File", path=path)
    graph.add_edge("service.py", "core.py", relationship="IMPORTS")
    graph.add_edge("api.py", "service.py", relationship="IMPORTS")
    graph.add_edge("unrelated.py", "core.py", relationship="CONTAINS")
    diff = "--- a/core.py\n+++ b/core.py\n@@ -1 +1 @@\n-old\n+new\n"
    result = ImpactAnalyzer(graph).analyze(diff).result
    assert {item["path"]: item["distance"] for item in result["affected_files"]} == {"service.py": 1, "api.py": 2}

@pytest.mark.asyncio
async def test_workspace_api_and_generation(client, checkout):
    root, git = checkout
    created = await client.post("/api/v1/repositories", json={"name": "fixture", "source": "local", "path": str(root)})
    assert created.status_code == 201
    repo_id = created.json()["id"]
    response = await client.get(f"/api/v1/repositories/{repo_id}/workspace", params={"file": "service.py", "kind": "source"})
    assert response.status_code == 200
    assert "return 1" in response.json()["content"]
    response = await client.post("/api/v1/tests/generate", json={"repository_id": repo_id, "target_file": "service.py", "target_symbol": "answer"})
    assert response.status_code == 200
    code = response.json()["primary_test_code"]
    assert "Path('service.py').read_text" in code
    compile(code, "generated.py", "exec")
    missing = await client.post("/api/v1/tests/generate", json={"repository_id": repo_id, "target_file": "missing.py"})
    assert missing.status_code == 422
    escaped = await client.get(f"/api/v1/repositories/{repo_id}/workspace", params={"file": "../outside.py"})
    assert escaped.status_code == 400

def test_managed_open_is_not_a_resource_leak():
    from app.models.bug_analysis.analyzer import BugAnalyzer
    result = BugAnalyzer().analyze('with open("data.txt") as stream:\n    data = stream.read()')
    assert not any(c["rule_id"] == "POTENTIAL_RESOURCE_LEAK" for c in result.result["candidates"])

def test_deleted_file_diff_has_correct_counts():
    from app.models.patch_intelligence.feature_extractor import PatchFeatureExtractor
    result = PatchFeatureExtractor().extract_from_diff("--- a/old.py\n+++ /dev/null\n@@ -1 +0,0 @@\n-removed\n")
    assert result.file_paths == ["old.py"]
    assert result.lines_deleted == 1

@pytest.mark.parametrize("code,rule", [
    ("def collect(items=[]):\n    return items", "MUTABLE_DEFAULT"),
    ("def collect(*, options={}):\n    return options", "MUTABLE_DEFAULT"),
    ("value = 4 / 0", "ZERO_DIVISOR"),
    ("value = 4 % 0", "ZERO_DIVISOR"),
])
def test_additional_bug_rules(code, rule):
    from app.models.bug_analysis.analyzer import BugAnalyzer
    candidates = BugAnalyzer().analyze(code).result["candidates"]
    assert any(c["rule_id"] == rule and c["is_hypothesis"] for c in candidates)

def test_safe_defaults_and_nonzero_divisor():
    from app.models.bug_analysis.analyzer import BugAnalyzer
    candidates = BugAnalyzer().analyze("def collect(items=None):\n    return 4 / 2").result["candidates"]
    assert not any(c["rule_id"] in {"MUTABLE_DEFAULT", "ZERO_DIVISOR"} for c in candidates)
