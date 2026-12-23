import time
from dataclasses import dataclass, field
from typing import Any, Optional
import re

from app.core.logging import get_logger
from app.knowledge.graph.interface import GraphStore, GraphNode
from app.knowledge.vector.faiss_store import FAISSVectorStore, SearchResult
from app.knowledge.vector.embeddings import EmbeddingService

logger = get_logger("knowledge.retrieval.hybrid")


def _belongs_to_repository(node: GraphNode, repository_id: str) -> bool:
    return node.properties.get("repository_id") == repository_id or (
        node.label == "Repository" and node.id == repository_id
    )


@dataclass
class EvidenceRecord:
    id: str
    repository_id: str
    revision: str | None
    file_path: str
    symbol: str | None
    start_line: int | None
    end_line: int | None
    content: str
    content_type: str
    retrieval_method: str  # "vector", "graph", "hybrid"
    relevance_score: float
    provenance: dict[str, Any] = field(default_factory=dict)  # How this evidence was found


@dataclass
class RetrievalResult:
    query: str
    repository_id: str
    evidence: list[EvidenceRecord]
    retrieval_mode: str  # "vector_only", "graph_only", "hybrid"
    degraded: bool = False  # True if a retrieval mechanism was unavailable
    degradation_reason: str | None = None
    timing_ms: float = 0.0


class HybridRetriever:
    """Combines dense semantic vector retrieval with knowledge graph traversal."""

    def __init__(
        self,
        graph_store: GraphStore,
        vector_store: FAISSVectorStore,
        embedding_service: EmbeddingService,
    ):
        self.graph_store = graph_store
        self.vector_store = vector_store
        self.embedding_service = embedding_service

    async def vector_only(
        self, query: str, repository_id: str, top_k: int = 10
    ) -> RetrievalResult:
        start_time = time.perf_counter()
        try:
            query_emb = await self.embedding_service.embed_text(query)
            search_results = await self.vector_store.search(
                query_embedding=query_emb,
                top_k=top_k,
                filters={"repository_id": repository_id},
            )

            evidence = []
            for idx, res in enumerate(search_results):
                rec = res.record
                meta = rec.metadata or {}
                evidence.append(
                    EvidenceRecord(
                        id=rec.id,
                        repository_id=rec.repository_id,
                        revision=meta.get("revision"),
                        file_path=meta.get("file_path", ""),
                        symbol=meta.get("symbol_name"),
                        start_line=meta.get("start_line"),
                        end_line=meta.get("end_line"),
                        content=rec.content,
                        content_type=rec.content_type,
                        retrieval_method="vector",
                        relevance_score=float(res.score),
                        provenance={
                            "rank": idx + 1,
                            "vector_score": float(res.score),
                            "embedding_model": self.embedding_service.get_model_name(),
                            "language": meta.get("language"),
                        },
                    )
                )

            timing_ms = (time.perf_counter() - start_time) * 1000.0
            return RetrievalResult(
                query=query,
                repository_id=repository_id,
                evidence=evidence,
                retrieval_mode="vector_only",
                timing_ms=timing_ms,
            )
        except Exception as e:
            logger.error(f"Vector search failed: {e}")
            timing_ms = (time.perf_counter() - start_time) * 1000.0
            return RetrievalResult(
                query=query,
                repository_id=repository_id,
                evidence=[],
                retrieval_mode="vector_only",
                degraded=True,
                degradation_reason=f"Vector search failed: {e}",
                timing_ms=timing_ms,
            )

    async def graph_only(
        self, query: str, repository_id: str, node_id: Optional[str] = None, top_k: int = 10
    ) -> RetrievalResult:
        start_time = time.perf_counter()
        try:
            evidence: list[EvidenceRecord] = []
            nodes_to_examine: list[GraphNode] = []

            if node_id:
                node = await self.graph_store.get_node(node_id)
                if node and _belongs_to_repository(node, repository_id):
                    nodes_to_examine.append(node)
                    neighbors_res = await self.graph_store.get_neighbors(node_id, direction="both")
                    nodes_to_examine.extend(n for n in neighbors_res.nodes if _belongs_to_repository(n, repository_id))
            else:
                # Find matching nodes from query terms
                query_tokens = [tok.lower() for tok in re.findall(r"\w+", query) if len(tok) >= 3]
                subgraph = await self.graph_store.query_subgraph(repository_id, max_depth=2)

                scored_nodes: list[tuple[float, GraphNode]] = []
                for node in subgraph.nodes:
                    if not _belongs_to_repository(node, repository_id):
                        continue
                    name = str(node.properties.get("name", "")).lower()
                    path = str(node.properties.get("path", "")).lower()
                    qname = str(node.properties.get("qualified_name", "")).lower()

                    match_score = 0.0
                    for tok in query_tokens:
                        if tok == name:
                            match_score += 1.0
                        elif tok in name:
                            match_score += 0.5
                        elif tok in qname:
                            match_score += 0.4
                        elif tok in path:
                            match_score += 0.3

                    if match_score > 0:
                        scored_nodes.append((match_score, node))

                scored_nodes.sort(key=lambda x: x[0], reverse=True)
                nodes_to_examine = [node for _, node in scored_nodes[:top_k]]

            # Convert nodes to EvidenceRecord
            for idx, node in enumerate(nodes_to_examine[:top_k]):
                props = node.properties
                content = props.get("signature") or props.get("docstring") or props.get("path") or f"Node: {node.id}"
                evidence.append(
                    EvidenceRecord(
                        id=f"graph:{node.id}",
                        repository_id=repository_id,
                        revision=props.get("revision"),
                        file_path=props.get("path") or props.get("file_path", ""),
                        symbol=props.get("name"),
                        start_line=props.get("start_line"),
                        end_line=props.get("end_line"),
                        content=str(content),
                        content_type=props.get("symbol_type") or node.label.lower(),
                        retrieval_method="graph",
                        relevance_score=max(0.1, 1.0 - (idx * 0.08)),
                        provenance={
                            "graph_node_id": node.id,
                            "label": node.label,
                            "rank": idx + 1,
                        },
                    )
                )

            timing_ms = (time.perf_counter() - start_time) * 1000.0
            return RetrievalResult(
                query=query,
                repository_id=repository_id,
                evidence=evidence,
                retrieval_mode="graph_only",
                timing_ms=timing_ms,
            )
        except Exception as e:
            logger.error(f"Graph traversal failed: {e}")
            timing_ms = (time.perf_counter() - start_time) * 1000.0
            return RetrievalResult(
                query=query,
                repository_id=repository_id,
                evidence=[],
                retrieval_mode="graph_only",
                degraded=True,
                degradation_reason=f"Graph retrieval failed: {e}",
                timing_ms=timing_ms,
            )

    async def retrieve(
        self, query: str, repository_id: str, mode: str = "hybrid", top_k: int = 10
    ) -> RetrievalResult:
        if mode == "vector_only":
            return await self.vector_only(query, repository_id, top_k=top_k)
        elif mode == "graph_only":
            return await self.graph_only(query, repository_id, top_k=top_k)

        # Hybrid retrieval
        start_time = time.perf_counter()
        degraded = False
        degradation_reasons: list[str] = []

        # 1. Step 1: Vector Search
        vector_res = await self.vector_only(query, repository_id, top_k=top_k)
        if vector_res.degraded:
            degraded = True
            degradation_reasons.append(vector_res.degradation_reason or "Vector search failed")
            # Fall back to graph only
            graph_res = await self.graph_only(query, repository_id, top_k=top_k)
            graph_res.retrieval_mode = "hybrid"
            graph_res.degraded = True
            graph_res.degradation_reason = "; ".join(degradation_reasons)
            return graph_res

        vector_evidence = vector_res.evidence

        # 2. Step 2: Graph Expansion from Top Vector Hits
        graph_evidence: list[EvidenceRecord] = []
        try:
            seen_nodes: set[str] = set()
            for v_item in vector_evidence[: min(5, len(vector_evidence))]:
                # Try finding node by symbol stable_id or file node
                node_ids = []
                sym = v_item.symbol
                fpath = v_item.file_path

                if v_item.provenance.get("stable_id"):
                    node_ids.append(v_item.provenance["stable_id"])
                if fpath:
                    normalized_path = fpath.replace("\\", "/").lstrip("/")
                    node_ids.append(f"{repository_id}:{normalized_path}")

                for nid in node_ids:
                    if nid in seen_nodes:
                        continue
                    seen_nodes.add(nid)

                    source_node = await self.graph_store.get_node(nid)
                    if not source_node or not _belongs_to_repository(source_node, repository_id):
                        continue

                    neighbors = await self.graph_store.get_neighbors(nid, direction="both")
                    for n in neighbors.nodes:
                        if not _belongs_to_repository(n, repository_id):
                            continue
                        if n.id in seen_nodes:
                            continue
                        seen_nodes.add(n.id)
                        props = n.properties
                        content = props.get("signature") or props.get("docstring") or props.get("path") or f"Symbol: {n.id}"
                        graph_evidence.append(
                            EvidenceRecord(
                                id=f"graph:{n.id}",
                                repository_id=repository_id,
                                revision=props.get("revision"),
                                file_path=props.get("path") or props.get("file_path", fpath),
                                symbol=props.get("name"),
                                start_line=props.get("start_line"),
                                end_line=props.get("end_line"),
                                content=str(content),
                                content_type=props.get("symbol_type") or n.label.lower(),
                                retrieval_method="graph",
                                relevance_score=v_item.relevance_score * 0.75,
                                provenance={
                                    "expanded_from_vector_hit": v_item.id,
                                    "graph_node_id": n.id,
                                    "label": n.label,
                                },
                            )
                        )
        except Exception as e:
            logger.warning(f"Graph expansion during hybrid retrieval failed: {e}")
            degraded = True
            degradation_reasons.append(f"Graph expansion failed: {e}")

        # 3. Step 3: Merge Duplicate Evidence & Rank
        merged_evidence_map: dict[str, EvidenceRecord] = {}

        def _dedup_key(ev: EvidenceRecord) -> str:
            if ev.file_path and ev.start_line is not None:
                return f"{ev.file_path}:{ev.start_line}:{ev.end_line}"
            if ev.file_path and ev.symbol:
                return f"{ev.file_path}:{ev.symbol}"
            return ev.id

        for item in vector_evidence:
            k = _dedup_key(item)
            merged_evidence_map[k] = item

        for g_item in graph_evidence:
            k = _dedup_key(g_item)
            if k in merged_evidence_map:
                # Duplicate discovered by both vector & graph -> boost score and merge provenance
                existing = merged_evidence_map[k]
                existing.retrieval_method = "hybrid"
                existing.relevance_score = min(1.0, (existing.relevance_score * 0.7) + (g_item.relevance_score * 0.5) + 0.1)
                existing.provenance["hybrid_cross_validated"] = True
                existing.provenance["graph_provenance"] = g_item.provenance
            else:
                merged_evidence_map[k] = g_item

        # 4. Step 4: Rank by score and truncate to top_k
        final_evidence = sorted(
            merged_evidence_map.values(), key=lambda x: x.relevance_score, reverse=True
        )[:top_k]

        timing_ms = (time.perf_counter() - start_time) * 1000.0
        return RetrievalResult(
            query=query,
            repository_id=repository_id,
            evidence=final_evidence,
            retrieval_mode="hybrid",
            degraded=degraded,
            degradation_reason="; ".join(degradation_reasons) if degradation_reasons else None,
            timing_ms=timing_ms,
        )
