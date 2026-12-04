import asyncio

import networkx as nx

from app.knowledge.service import get_knowledge_service
from app.knowledge.vector.faiss_store import FAISSVectorStore, VectorRecord
from app.models.registry import ModelInfo, get_model_registry
from app.schemas.common import ModelCapability, ServiceStatus


CHECK_DIFF = """--- a/math_tools.py
+++ b/math_tools.py
@@ -1 +1 @@
-value = 1
+value = 2
"""


async def check_retrieval() -> str:
    embedder = await get_knowledge_service().get_embedding_service()
    label = "calculate invoice total"
    vector = await embedder.embed_text(label)
    # In-memory check. The production vector index is never modified.
    store = FAISSVectorStore("unused", dimension=embedder.get_dimension())
    await store.add_records([VectorRecord("check", "check", label, "source_code", embedding=vector)])
    matches = await store.search(vector, top_k=1, filters={"repository_id": "check"})
    if not matches or matches[0].score < 0.9:
        raise RuntimeError("Embedding search did not return the expected result")
    return "Local feature hashing" if embedder.is_fallback() else embedder.get_model_name()


async def get_model_capabilities() -> list[ModelCapability]:
    registry = await asyncio.to_thread(get_model_registry)
    graph = nx.DiGraph()
    graph.add_node("lib", path="math_tools.py", label="File")
    graph.add_node("app", path="app.py", label="File")
    graph.add_edge("app", "lib", relationship="IMPORTS")
    checks = {
        "patch_intelligence": ({"diff_text": CHECK_DIFF}, lambda data: bool(data.get("prediction"))),
        "code_intelligence": ({"code_snippet": "def add(a, b):\n    return a + b"},
                              lambda data: data.get("static_analysis_facts", {}).get("symbol_name") == "add"),
        "bug_analysis": ({"code_snippet": "def total():\n    return 1 / 0"},
                         lambda data: any(item["rule_id"] == "ZERO_DIVISOR" for item in data.get("candidates", []))),
        "impact_prediction": ({"diff_text": CHECK_DIFF, "graph": graph},
                              lambda data: any(item["path"] == "app.py" for item in data.get("affected_files", []))),
        "architecture_intelligence": ({"graph": graph, "repo_files": [], "repo_symbols": []},
                                      lambda data: bool(data.get("levels"))),
        "engineering_risk": ({"diff_text": CHECK_DIFF}, lambda data: bool(data.get("signals"))),
    }
    methods = {
        "code_intelligence": "Static analysis",
        "bug_analysis": "Diagnostic rules",
        "impact_prediction": "Dependency graph",
        "architecture_intelligence": "Graph analysis",
        "engineering_risk": "Weighted rules",
    }

    async def check(info: ModelInfo) -> ModelCapability:
        available = False
        method = methods.get(info.name)
        detail = None
        version = info.version
        limitations = list(info.limitations)
        try:
            if info.name == "embedding_retrieval":
                method = await check_retrieval()
                available = True
                if method == "Local feature hashing":
                    limitations.append("Uses an offline hash-based embedding model")
            else:
                inputs, passes = checks[info.name]
                result = await registry.invoke(info.name, **inputs)
                version = result.model_version
                available = result.status == "success" and passes(result.result)
                if info.name == "patch_intelligence":
                    method = {
                        "tfidf_logistic_classifier": "Trained TF-IDF classifier",
                        "hybrid_neural_classifier": "Trained Transformer + MLP",
                        "rule_based_heuristic": "Patch rules",
                    }.get(result.result.get("method"))
                    if result.result.get("is_heuristic") and info.status.value == "trained":
                        detail = "Trained inference failed during the check. Local rules are running."
        except Exception:
            available = False
        status = info.status.value if not detail else "heuristic"
        return ModelCapability(
            name=info.name, status=status, version=version, description=info.description,
            limitations=limitations,
            availability=ServiceStatus.AVAILABLE if available else ServiceStatus.UNAVAILABLE,
            method=method, readiness_detail=detail or (
                "Built-in runtime check passed." if available else "Built-in runtime check failed."
            ),
        )

    return await asyncio.gather(*(check(info) for info in registry.list_models()))
