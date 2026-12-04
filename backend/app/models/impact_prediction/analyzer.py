from dataclasses import dataclass, field
from typing import Optional, Any
from app.models.registry import ModelResult
from app.models.patch_intelligence.feature_extractor import PatchFeatureExtractor

try:
    import networkx as nx
except ImportError:
    nx = None


@dataclass
class ChangedFile:
    path: str
    symbols_changed: list[str] = field(default_factory=list)


@dataclass
class AffectedFile:
    path: str
    relationship_type: str  # "IMPORTS", "CALLS", "DEPENDS_ON", "TRANSITIVE"
    distance: int
    affected_symbols: list[str] = field(default_factory=list)


class ImpactAnalyzer:
    """Predicts downstream blast radius and affected tests across graph relationships."""

    def __init__(self, graph_store: Optional[Any] = None):
        self.graph_store = graph_store
        self.feature_extractor = PatchFeatureExtractor()

    def analyze(self, diff_text: str, repository_id: str = "repo", graph: Any = None) -> ModelResult:
        features = self.feature_extractor.extract_from_diff(diff_text)
        changed_paths = features.file_paths

        changed_files = [ChangedFile(path=p) for p in changed_paths]
        affected_files: list[AffectedFile] = []
        affected_tests: list[str] = []
        signals_used: list[str] = []

        # Graph-based traversal if graph_store or NetworkX graph is available
        if graph is None and self.graph_store is not None:
            if hasattr(self.graph_store, "successors") and hasattr(self.graph_store, "nodes"):
                graph = self.graph_store
            elif hasattr(self.graph_store, "graph") and hasattr(getattr(self.graph_store, "graph"), "successors"):
                graph = self.graph_store.graph

        if graph is not None:
            signals_used.extend(["IMPORTS", "CALLS", "DEPENDS_ON", "TESTS"])
            # Graph edges point from importer/caller to dependency. Walk reverse
            # edges from changed dependencies, then continue transitively.
            path_by_id = {
                node_id: str(data.get("path") or data.get("properties", {}).get("path") or node_id).replace("\\", "/")
                for node_id, data in graph.nodes(data=True)
            }
            id_by_path = {path: node_id for node_id, path in path_by_id.items()}
            for changed_path in changed_paths:
                start = id_by_path.get(changed_path, changed_path)
                if start not in graph:
                    continue
                queue = [(start, 0)]
                visited = {start}
                while queue:
                    node_id, depth = queue.pop(0)
                    if depth >= 6:
                        continue
                    for predecessor in graph.predecessors(node_id):
                        if predecessor in visited:
                            continue
                        edge_data = graph.get_edge_data(predecessor, node_id) or {}
                        relationships = [d.get("relationship", d.get("relation", "DEPENDS_ON")) for d in (edge_data.values() if graph.is_multigraph() else [edge_data])]
                        supported = {"IMPORTS", "CALLS", "DEPENDS_ON", "TESTS"}
                        if not any(rel in supported for rel in relationships):
                            continue
                        visited.add(predecessor)
                        queue.append((predecessor, depth + 1))
                        path = path_by_id.get(predecessor, predecessor)
                        rel = relationships[0] if relationships else "DEPENDS_ON"
                        label = str(graph.nodes[predecessor].get("label", "" )).lower()
                        if label == "test" or "test" in path.lower():
                            if path not in affected_tests:
                                affected_tests.append(path)
                        elif label in ("file", "configfile", "") and path not in changed_paths:
                            affected_files.append(AffectedFile(path=path, relationship_type=rel, distance=depth + 1))
        else:
            # Fallback path-heuristic when graph is unpopulated
            signals_used.append("DIFF_PATHS_ONLY")

        affected_files = list({af.path: af for af in sorted(affected_files, key=lambda af: -af.distance)}.values())
        summary = (
            f"Impact analysis for {len(changed_files)} changed files. "
            f"Identified {len(affected_files)} downstream affected files and {len(affected_tests)} affected tests."
        )
        if graph is None:
            summary = f"Identified {len(changed_files)} changed files in the diff. Dependency data is unavailable, so downstream impact could not be determined."

        return ModelResult(
            model_name="impact_prediction",
            model_version="0.1.0-graph-heuristic",
            status="success" if graph is not None else "degraded",
            evidence=[
                {"changed_files_count": len(changed_files)},
                {"affected_files_count": len(affected_files)},
                {"affected_tests_count": len(affected_tests)},
            ],
            result={
                "changed_files": [
                    {"path": cf.path, "symbols_changed": cf.symbols_changed}
                    for cf in changed_files
                ],
                "affected_files": [
                    {
                        "path": af.path,
                        "relationship_type": af.relationship_type,
                        "distance": af.distance,
                        "affected_symbols": af.affected_symbols,
                    }
                    for af in affected_files
                ],
                "affected_tests": affected_tests,
                "impact_summary": summary,
                "signals_used": signals_used,
            },
        )
