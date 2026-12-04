from dataclasses import dataclass, field
from typing import Optional, Any
from app.models.registry import ModelResult


@dataclass
class RetrievalItem:
    id: str
    score: float
    content: str
    metadata: dict[str, Any] = field(default_factory=dict)


class RetrievalAnalyzer:
    """Evaluates and interfaces with vector search and document retrieval models."""

    def __init__(self, vector_store: Optional[Any] = None, embedding_model: Optional[str] = "all-MiniLM-L6-v2"):
        self.vector_store = vector_store
        self.embedding_model = embedding_model

    def evaluate_retrieval(
        self,
        retrieved_ids: list[str],
        relevant_ids: set[str] | list[str],
        k_values: list[int] = [1, 3, 5, 10],
    ) -> dict[str, float]:
        """Calculates Recall@K and Mean Reciprocal Rank (MRR)."""
        rel_set = set(relevant_ids)
        if not rel_set or not retrieved_ids:
            return {"mrr": 0.0, **{f"recall@{k}": 0.0 for k in k_values}}

        # MRR
        mrr = 0.0
        for rank, item_id in enumerate(retrieved_ids, start=1):
            if item_id in rel_set:
                mrr = 1.0 / rank
                break

        metrics = {"mrr": round(mrr, 4)}

        # Recall@K
        for k in k_values:
            top_k = set(retrieved_ids[:k])
            hits = len(top_k.intersection(rel_set))
            recall_k = hits / len(rel_set)
            metrics[f"recall@{k}"] = round(recall_k, 4)

        return metrics

    def analyze(
        self,
        query: str,
        retrieved_items: Optional[list[dict[str, Any]]] = None,
        ground_truth_ids: Optional[list[str]] = None,
    ) -> ModelResult:
        items = retrieved_items or []
        retrieved_ids = [item.get("id", "") for item in items]

        metrics = {}
        if ground_truth_ids:
            metrics = self.evaluate_retrieval(retrieved_ids, ground_truth_ids)

        evidence = [
            {"query": query},
            {"retrieved_count": len(items)},
            {"has_evaluation": bool(ground_truth_ids)},
        ]

        return ModelResult(
            model_name="embedding_retrieval",
            model_version="0.1.0-retrieval",
            status="success",
            confidence=0.90,
            evidence=evidence,
            result={
                "query": query,
                "model_name": self.embedding_model,
                "items": items,
                "evaluation_metrics": metrics,
            },
        )
