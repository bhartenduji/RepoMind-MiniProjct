import time
import inspect
import asyncio
import threading
from datetime import datetime, timezone
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Optional


class ModelStatus(str, Enum):
    AVAILABLE = "available"
    EXPERIMENTAL = "experimental"
    HEURISTIC = "heuristic"
    TRAINED = "trained"
    UNAVAILABLE = "unavailable"
    BLOCKED = "blocked"


@dataclass
class ModelInfo:
    name: str
    version: str
    status: ModelStatus
    description: str
    limitations: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class ModelResult:
    model_name: str
    model_version: str
    status: str  # "success", "error", "degraded"
    result: dict[str, Any] = field(default_factory=dict)
    confidence: Optional[float] = None
    evidence: list[dict[str, Any]] = field(default_factory=list)
    timing_ms: float = 0.0
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


class ModelRegistry:
    _instance: Optional["ModelRegistry"] = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super().__new__(cls)
                cls._instance._models = {}
                cls._instance._handlers = {}
                cls._instance._last_execution = {}
            return cls._instance

    def register(self, name: str, info: ModelInfo, handler: Callable) -> None:
        with self._lock:
            self._models[name] = info
            self._handlers[name] = handler

    def get_info(self, name: str) -> Optional[ModelInfo]:
        with self._lock:
            return self._models.get(name)

    def list_models(self) -> list[ModelInfo]:
        with self._lock:
            return list(self._models.values())

    def last_execution(self, name: str) -> Optional[datetime]:
        with self._lock:
            return self._last_execution.get(name)

    async def invoke(self, name: str, *, probe: bool = False, **kwargs) -> ModelResult:
        with self._lock:
            info = self._models.get(name)
            handler = self._handlers.get(name)

        if not info or not handler:
            return ModelResult(
                model_name=name,
                model_version="unknown",
                status="error",
                errors=[f"Model '{name}' is not registered."],
            )

        if not probe:
            with self._lock:
                self._last_execution[name] = datetime.now(timezone.utc)

        start_time = time.perf_counter()
        try:
            if inspect.iscoroutinefunction(handler):
                res = await handler(**kwargs)
            else:
                res = await asyncio.to_thread(handler, **kwargs)

            elapsed_ms = (time.perf_counter() - start_time) * 1000.0

            if isinstance(res, ModelResult):
                res.timing_ms = elapsed_ms
                return res

            if isinstance(res, dict):
                return ModelResult(
                    model_name=info.name,
                    model_version=info.version,
                    status="success",
                    result=res,
                    timing_ms=elapsed_ms,
                )

            return ModelResult(
                model_name=info.name,
                model_version=info.version,
                status="success",
                result={"data": res},
                timing_ms=elapsed_ms,
            )

        except Exception as e:
            elapsed_ms = (time.perf_counter() - start_time) * 1000.0
            return ModelResult(
                model_name=info.name,
                model_version=info.version,
                status="error",
                result={},
                timing_ms=elapsed_ms,
                errors=[str(e)],
            )


def _init_default_models(registry: ModelRegistry) -> None:
    from pathlib import Path
    from app.core.config import get_settings
    from app.models.patch_intelligence import PatchAnalyzer
    from app.models.code_intelligence import CodeAnalyzer
    from app.models.bug_analysis import BugAnalyzer
    from app.models.impact_prediction import ImpactAnalyzer
    from app.models.architecture import ArchitectureAnalyzer
    from app.models.embeddings import RetrievalAnalyzer
    from app.models.engineering_risk import RiskAnalyzer

    settings = get_settings()

    # Discover trained patch model files
    ckpt_candidates = [
        settings.patch_model_checkpoint,
        "./artifacts/patch_model/patch_classifier.pt",
        "artifacts/patch_model/patch_classifier.pt",
        "backend/artifacts/patch_model/patch_classifier.pt",
    ]
    vocab_candidates = [
        settings.patch_model_tokenizer,
        "./artifacts/patch_model/vocab.json",
        "artifacts/patch_model/vocab.json",
        "backend/artifacts/patch_model/vocab.json",
    ]
    ckpt_file = next((str(Path(p).resolve()) for p in ckpt_candidates
                      if p and (Path(p).is_file() or Path(p).with_name("patch_classifier_v2.joblib").is_file())), None)
    vocab_file = next((str(Path(p).resolve()) for p in vocab_candidates if p and Path(p).exists()), None)

    patch = PatchAnalyzer(checkpoint_path=ckpt_file, vocab_path=vocab_file)
    is_trained = patch.model is not None or patch.linear_model is not None

    registry.register(
        "patch_intelligence",
        ModelInfo(
            name="patch_intelligence",
            version="0.2.0-tfidf-logistic" if patch.linear_model is not None else ("0.1.0-trained" if is_trained else "0.1.0"),
            status=ModelStatus.TRAINED if is_trained else ModelStatus.HEURISTIC,
            description="Patch intent classification (bug-fix vs non-bug-fix)",
            limitations=["Accuracy has not been established on unseen repositories"] if is_trained
            else ["Using local rules because trained weights could not be loaded"],
            metadata={"is_trained": is_trained, "checkpoint": ckpt_file, "vocab": vocab_file},
        ),
        lambda **kwargs: patch.analyze(kwargs.get("diff_text", kwargs.get("diff", ""))),
    )

    code_analyzer = CodeAnalyzer()
    registry.register(
        "code_intelligence",
        ModelInfo(
            name="code_intelligence",
            version="0.2.0-static",
            status=ModelStatus.HEURISTIC,
            description="Code explanation and symbol summarization",
            limitations=["Python AST provides symbol details; other languages use basic text analysis"],
        ),
        lambda **kwargs: code_analyzer.analyze(
            code_snippet=kwargs.get("code_snippet", kwargs.get("code", "")),
            language=kwargs.get("language", "python"),
        ),
    )

    bug_analyzer = BugAnalyzer()
    registry.register(
        "bug_analysis",
        ModelInfo(
            name="bug_analysis",
            version="0.1.0",
            status=ModelStatus.HEURISTIC,
            description="Bug investigation and root-cause analysis",
            limitations=["Ranks likely causes from source and failure evidence"],
        ),
        lambda **kwargs: bug_analyzer.analyze(
            code_snippet=kwargs.get("code_snippet", kwargs.get("code", "")),
            function_context=kwargs.get("function_context"),
            error_message=kwargs.get("error_message"),
            test_failures=kwargs.get("test_failures"),
        ),
    )

    impact_analyzer = ImpactAnalyzer()
    registry.register(
        "impact_prediction",
        ModelInfo(
            name="impact_prediction",
            version="0.1.0",
            status=ModelStatus.HEURISTIC,
            description="Change impact prediction via dependency graph",
            limitations=["Coverage depends on indexed dependencies"],
        ),
        lambda **kwargs: impact_analyzer.analyze(
            diff_text=kwargs.get("diff_text", kwargs.get("diff", "")),
            repository_id=kwargs.get("repository_id", "repo"),
            graph=kwargs.get("graph"),
        ),
    )

    arch_analyzer = ArchitectureAnalyzer()
    registry.register(
        "architecture_intelligence",
        ModelInfo(
            name="architecture_intelligence",
            version="0.1.0",
            status=ModelStatus.AVAILABLE,
            description="Architecture analysis using deterministic graph algorithms",
            limitations=[],
        ),
        lambda **kwargs: arch_analyzer.analyze(
            repository_id=kwargs.get("repository_id", "repo"),
            graph_override=kwargs.get("graph"),
            repo_files=kwargs.get("repo_files"),
            repo_symbols=kwargs.get("repo_symbols"),
        ),
    )

    retrieval_analyzer = RetrievalAnalyzer()
    registry.register(
        "embedding_retrieval",
        ModelInfo(
            name="embedding_retrieval",
            version="0.1.0",
            status=ModelStatus.AVAILABLE,
            description="Code and documentation embeddings with vector search evaluation",
            limitations=[],
        ),
        lambda **kwargs: retrieval_analyzer.analyze(
            query=kwargs.get("query", ""),
            retrieved_items=kwargs.get("retrieved_items"),
            ground_truth_ids=kwargs.get("ground_truth_ids"),
        ),
    )

    risk_analyzer = RiskAnalyzer()
    registry.register(
        "engineering_risk",
        ModelInfo(
            name="engineering_risk",
            version="0.1.0",
            status=ModelStatus.HEURISTIC,
            description="Explainable engineering risk scoring",
            limitations=["Heuristic baseline; not calibrated against labeled production incident datasets"],
        ),
        lambda **kwargs: risk_analyzer.analyze(
            diff_text=kwargs.get("diff_text", kwargs.get("diff")),
            features=kwargs.get("features"),
            dependency_centrality=kwargs.get("dependency_centrality", 0.0),
            churn_score=kwargs.get("churn_score", 0.0),
            complexity_score=kwargs.get("complexity_score", 0.0),
            bug_history_score=kwargs.get("bug_history_score", 0.0),
        ),
    )


_registry = None
_registry_init_lock = threading.Lock()


def get_model_registry() -> ModelRegistry:
    global _registry
    if _registry is None:
        with _registry_init_lock:
            if _registry is None:
                registry = ModelRegistry()
                _init_default_models(registry)
                _registry = registry
    return _registry

