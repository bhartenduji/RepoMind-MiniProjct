import pytest
import networkx as nx

from app.models.registry import get_model_registry, ModelStatus, ModelInfo
from app.models.patch_intelligence.feature_extractor import PatchFeatureExtractor
from app.models.patch_intelligence.tokenizer import DiffTokenizer
from app.models.patch_intelligence.analyzer import PatchAnalyzer
from app.models.code_intelligence.analyzer import CodeAnalyzer
from app.models.bug_analysis.analyzer import BugAnalyzer
from app.models.impact_prediction.analyzer import ImpactAnalyzer
from app.models.architecture.analyzer import ArchitectureAnalyzer
from app.models.engineering_risk.analyzer import RiskAnalyzer


SAMPLE_BUG_DIFF = """diff --git a/app/core.py b/app/core.py
index abc1234..def5678 100644
--- a/app/core.py
+++ b/app/core.py
@@ -10,3 +10,4 @@ def run_process():
-    val = None
+    # fix null pointer bug
+    val = "initialized"
     return val
"""

SAMPLE_FEAT_DIFF = """diff --git a/app/service.py b/app/service.py
new file mode 100644
--- /dev/null
+++ b/app/service.py
@@ -0,0 +1,5 @@
+def add_new_feature():
+    return "feature added"
"""

SAMPLE_DOC_DIFF = """diff --git a/README.md b/README.md
--- a/README.md
+++ b/README.md
@@ -1,2 +1,3 @@
 # Title
+Added documentation notes.
"""


def test_patch_feature_extractor():
    extractor = PatchFeatureExtractor()
    features = extractor.extract_from_diff(SAMPLE_BUG_DIFF)

    assert features.files_changed == 1
    assert features.lines_added == 2
    assert features.lines_deleted == 1
    assert "python" in features.languages_affected
    assert features.hunks_count == 1
    assert not features.binary_files_changed


def test_diff_tokenizer():
    tokenizer = DiffTokenizer()
    corpus = [SAMPLE_BUG_DIFF, SAMPLE_FEAT_DIFF]
    tokenizer.build_vocab_from_corpus(corpus, max_vocab_size=100)

    encoded = tokenizer.encode(SAMPLE_BUG_DIFF, max_length=32)
    assert len(encoded) == 32
    assert encoded[0] == tokenizer.cls_token_id

    decoded = tokenizer.decode(encoded)
    assert len(decoded) > 0


def test_patch_analyzer_heuristic():
    analyzer = PatchAnalyzer()

    # Bug fix diff
    res_bug = analyzer.analyze(SAMPLE_BUG_DIFF)
    assert res_bug.status == "success"
    assert res_bug.result["prediction"] == "bug_fix"
    assert res_bug.result["is_heuristic"] is True

    # Feature diff
    res_feat = analyzer.analyze(SAMPLE_FEAT_DIFF)
    assert res_feat.status == "success"
    assert res_feat.result["prediction"] == "feature"

    # Documentation diff
    res_doc = analyzer.analyze(SAMPLE_DOC_DIFF)
    assert res_doc.status == "success"
    assert res_doc.result["prediction"] == "documentation"


def test_code_analyzer_deterministic():
    analyzer = CodeAnalyzer()
    code = '''
def process_data(items: list, limit: int = 10) -> int:
    """Processes items up to limit."""
    count = 0
    for item in items:
        if count >= limit:
            break
        count += 1
    return count
'''
    res = analyzer.analyze(code, language="python")
    assert res.status == "success"
    facts = res.result["static_analysis_facts"]
    assert facts["symbol_name"] == "process_data"
    assert facts["return_type"] == "int"
    assert len(facts["parameters"]) == 2
    assert facts["complexity"]["branch_count"] >= 2
    assert facts["complexity"]["cyclomatic_complexity"] >= 3


def test_bug_analyzer():
    analyzer = BugAnalyzer()
    buggy_code = '''
def dangerous_handler():
    try:
        x = 1 / 0
    except:
        pass
    return True
    print("unreachable dead code")
'''
    res = analyzer.analyze(buggy_code, error_message="ZeroDivisionError: division by zero")
    assert res.status == "success"
    candidates = res.result["candidates"]
    assert len(candidates) >= 2

    rules = {c["rule_id"] for c in candidates}
    assert "BARE_EXCEPT" in rules or "SILENT_EXCEPTION" in rules
    assert "DEAD_CODE" in rules
    # Confirm every candidate is explicitly marked as hypothesis or confirmed
    for c in candidates:
        assert isinstance(c["is_hypothesis"], bool)


def test_impact_analyzer_with_graph():
    # Construct a sample dependency graph
    G = nx.DiGraph()
    G.add_edge("app/service.py", "app/core.py", relation="IMPORTS")
    G.add_edge("tests/test_core.py", "app/core.py", relation="TESTS")

    analyzer = ImpactAnalyzer(graph_store=G)
    res = analyzer.analyze(SAMPLE_BUG_DIFF)

    assert res.status == "success"
    assert "app/service.py" in [af["path"] for af in res.result["affected_files"]]
    assert "tests/test_core.py" in res.result["affected_tests"]


def test_architecture_analyzer_with_cycles_and_hotspots():
    G = nx.DiGraph()
    # Cycle between A and B
    G.add_edge("module_a", "module_b")
    G.add_edge("module_b", "module_a")

    # Isolated node C
    G.add_node("isolated_c")

    # Layer violation: core -> api
    G.add_edge("core.utils", "api.routes")

    analyzer = ArchitectureAnalyzer(graph_store=G)
    res = analyzer.analyze(repository_id="test-repo")

    assert res.status == "success"
    circ = res.result["circular_dependencies"]
    assert len(circ) >= 1
    assert "isolated_c" in res.result["isolated_modules"]
    assert len(res.result["layer_violations"]) >= 1


def test_dynamic_architecture_levels_no_presentation():
    analyzer = ArchitectureAnalyzer()
    repo_files = [
        {"path": "api/main.py", "language": "python", "file_type": "source", "line_count": 50},
        {"path": "parsing/parser.py", "language": "python", "file_type": "source", "line_count": 120},
        {"path": "models/classifier.py", "language": "python", "file_type": "source", "line_count": 200},
        {"path": "tests/test_main.py", "language": "python", "file_type": "test", "line_count": 40},
    ]
    repo_symbols = [
        {"name": "BugClassifier", "symbol_type": "class", "language": "python", "signature": None, "qualified_name": "models.classifier.BugClassifier"},
        {"name": "predict", "symbol_type": "method", "language": "python", "signature": "(self, x)", "qualified_name": "BugClassifier.predict"},
    ]
    res = analyzer.analyze(repository_id="test-backend-only", repo_files=repo_files, repo_symbols=repo_symbols)
    assert res.status == "success"
    levels = res.result["levels"]
    assert len(levels) == 4

    # Level 1 must NOT have Presentation Layer
    l1 = levels[0]["mermaid_diagram"]
    assert "Presentation Layer" not in l1
    assert "Vite / React Dashboard" not in l1
    assert "CoreEngine" in l1

    # Level 4 must feature discovered classes
    l4 = levels[3]["mermaid_diagram"]
    assert "BugClassifier" in l4


def test_dynamic_architecture_levels_with_presentation():
    analyzer = ArchitectureAnalyzer()
    repo_files = [
        {"path": "frontend/src/App.tsx", "language": "typescript", "file_type": "source", "line_count": 80},
        {"path": "frontend/src/components/Dashboard.tsx", "language": "typescript", "file_type": "source", "line_count": 150},
        {"path": "api/main.py", "language": "python", "file_type": "source", "line_count": 50},
    ]
    res = analyzer.analyze(repository_id="test-fullstack", repo_files=repo_files, repo_symbols=[])
    assert res.status == "success"
    levels = res.result["levels"]
    l1 = levels[0]["mermaid_diagram"]
    assert "Presentation Layer" in l1
    assert "App.tsx" in l1


def test_risk_analyzer():
    analyzer = RiskAnalyzer()

    # Low risk (small change with tests)
    low_diff = """diff --git a/tests/test_x.py b/tests/test_x.py
--- a/tests/test_x.py
+++ b/tests/test_x.py
@@ -1 +1,2 @@
 # test
+# update
"""
    low_res = analyzer.analyze(diff_text=low_diff)
    assert low_res.result["category"] in ("LOW", "MEDIUM")
    assert low_res.result["is_heuristic"] is True

    # High risk (large change, no tests, high centrality and churn)
    high_diff = """diff --git a/core.py b/core.py
--- a/core.py
+++ b/core.py
@@ -1 +1,500 @@
""" + "".join(f"+ line_{i}\n" for i in range(500))

    high_res = analyzer.analyze(
        diff_text=high_diff,
        dependency_centrality=0.9,
        churn_score=0.8,
        complexity_score=0.85,
    )
    assert high_res.result["category"] in ("HIGH", "CRITICAL")
    assert high_res.result["score"] >= 0.5


@pytest.mark.asyncio
async def test_model_registry():
    registry = get_model_registry()
    models = registry.list_models()

    assert len(models) >= 7
    model_names = {m.name for m in models}
    expected = {
        "patch_intelligence",
        "code_intelligence",
        "bug_analysis",
        "impact_prediction",
        "architecture_intelligence",
        "embedding_retrieval",
        "engineering_risk",
    }
    assert expected.issubset(model_names)

    # Test invoking patch_intelligence via registry
    res = await registry.invoke("patch_intelligence", diff_text=SAMPLE_BUG_DIFF)
    assert res.status == "success"
    assert res.result["prediction"] == "bug_fix"


@pytest.mark.asyncio
async def test_intelligence_endpoints(client):
    # 1. Patch analysis endpoint
    resp = await client.post("/api/v1/intelligence/patch", json={"diff_text": SAMPLE_BUG_DIFF})
    assert resp.status_code == 200
    data = resp.json()
    assert data["prediction"] == "bug_fix"
    assert isinstance(data["is_heuristic"], bool)
    assert data["method"] in ["hybrid_neural_classifier", "rule_based_heuristic", "tfidf_logistic_classifier"]
    assert data["provenance"]["engine"] == data["model_name"]
    assert data["provenance"]["engine_version"] == data["model_version"]
    assert data["provenance"]["source_scope"] == "submitted_diff"

    # 2. Bug analysis endpoint
    resp = await client.post("/api/v1/intelligence/bug-analysis", json={
        "code_snippet": "def fn():\n    try:\n        x = 1\n    except:\n        pass\n"
    })
    assert resp.status_code == 200
    bug_data = resp.json()
    assert len(bug_data["candidates"]) >= 1
    assert bug_data["provenance"]["source_scope"] == "user_supplied_snippet"
    assert bug_data["provenance"]["source_locations"] == []

    # 3. Impact analysis endpoint
    resp = await client.post("/api/v1/intelligence/impact", json={"diff_text": SAMPLE_BUG_DIFF})
    assert resp.status_code == 200
    assert "impact_summary" in resp.json()
    assert resp.json()["provenance"]["engine_version"] == resp.json()["model_version"]
    assert resp.json()["provenance"]["source_scope"] == "submitted_diff"

    # 4. Architecture analysis endpoint
    resp = await client.post("/api/v1/intelligence/architecture", json={"repository_id": "test-repo"})
    assert resp.status_code == 200
    assert "modules" in resp.json()
    assert resp.json()["provenance"]["source_scope"] == "repository_unavailable"

    # 5. Risk analysis endpoint
    resp = await client.post("/api/v1/intelligence/risk", json={"diff_text": SAMPLE_BUG_DIFF})
    assert resp.status_code == 200
    assert "score" in resp.json()
    assert resp.json()["provenance"]["source_scope"] == "submitted_diff"


@pytest.mark.asyncio
async def test_active_trained_patch_model(client):
    from pathlib import Path
    ckpt = Path("artifacts/patch_model/patch_classifier.pt")
    vocab = Path("artifacts/patch_model/vocab.json")
    if not (ckpt.exists() and vocab.exists()):
        pytest.skip("Trained patch model artifacts not present")

    resp = await client.post("/api/v1/intelligence/patch", json={"diff_text": SAMPLE_BUG_DIFF})
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "success"
    assert data["confidence"] > 0.0
    assert data["method"] == ("tfidf_logistic_classifier" if Path("artifacts/patch_model/patch_classifier_v2.joblib").exists() else "hybrid_neural_classifier")
    assert data["is_heuristic"] is False
    assert "lines_added" in data["features"]
    assert "prediction" in data
