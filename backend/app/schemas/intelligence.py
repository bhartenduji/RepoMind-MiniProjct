from pydantic import BaseModel, Field
from typing import Any, Optional
from datetime import datetime
from app.schemas.common import LLMExplanation


class AnalysisProvenance(BaseModel):
    engine: str
    engine_version: str
    source_scope: str
    repository_id: Optional[str] = None
    indexed_commit: Optional[str] = None
    index_status: Optional[str] = None
    index_job_id: Optional[str] = None
    indexed_at: Optional[datetime] = None
    source_locations: list[str] = Field(default_factory=list)


class PatchAnalysisRequest(BaseModel):
    diff_text: str = Field(..., description="Unified diff text to analyze")


class PatchAnalysisResponse(BaseModel):
    model_name: str
    model_version: str
    status: str
    confidence: Optional[float] = None
    prediction: str
    is_heuristic: bool
    method: str
    probabilities: Optional[list[float]] = None
    evaluation: Optional[dict[str, Any]] = None
    features: dict[str, Any] = {}
    evidence: list[dict[str, Any]] = []
    warnings: list[str] = []
    provenance: Optional[AnalysisProvenance] = None


class BugAnalysisRequest(BaseModel):
    code_snippet: str = Field(..., description="Code snippet to investigate")
    function_context: Optional[str] = None
    error_message: Optional[str] = None
    test_failures: Optional[list[str]] = None
    use_llm: bool = False


class BugCandidateSchema(BaseModel):
    location: str
    description: str
    severity: str
    confidence: float
    evidence: list[str] = []
    is_hypothesis: bool
    rule_id: str = ""


class BugAnalysisResponse(BaseModel):
    model_name: str
    model_version: str
    status: str
    confidence: Optional[float] = None
    candidates: list[BugCandidateSchema] = []
    recommended_verification: list[str] = []
    llm_explanation: Optional[LLMExplanation] = None
    evidence: list[dict[str, Any]] = []
    provenance: Optional[AnalysisProvenance] = None


class ImpactAnalysisRequest(BaseModel):
    diff_text: str = Field(..., description="Unified diff of the changes")
    repository_id: str = Field(default="repo", description="Repository ID")


class ImpactAnalysisResponse(BaseModel):
    model_name: str
    model_version: str
    status: str
    confidence: Optional[float] = None
    changed_files: list[dict[str, Any]] = []
    affected_files: list[dict[str, Any]] = []
    affected_tests: list[str] = []
    impact_summary: str
    signals_used: list[str] = []
    provenance: Optional[AnalysisProvenance] = None


class ArchitectureAnalysisRequest(BaseModel):
    repository_id: str = Field(default="repo", description="Repository ID")


class ArchitectureAnalysisResponse(BaseModel):
    model_name: str
    model_version: str
    status: str
    confidence: Optional[float] = None
    modules: list[dict[str, Any]] = []
    circular_dependencies: list[list[str]] = []
    hotspots: list[dict[str, Any]] = []
    isolated_modules: list[str] = []
    layer_violations: list[dict[str, Any]] = []
    structural_concerns: list[dict[str, Any]] = []
    levels: list[dict[str, Any]] = []
    recommendations: list[dict[str, Any]] = []
    overall_health_score: Optional[float] = None
    provenance: Optional[AnalysisProvenance] = None


class RiskAnalysisRequest(BaseModel):
    diff_text: Optional[str] = None
    repository_id: Optional[str] = None
    dependency_centrality: float = 0.0
    churn_score: float = 0.0
    complexity_score: float = 0.0
    bug_history_score: float = 0.0
    use_llm: bool = False


class RiskAnalysisResponse(BaseModel):
    model_name: str
    model_version: str
    status: str
    confidence: Optional[float] = None
    score: float
    category: str
    signals: dict[str, Any] = {}
    is_heuristic: bool
    limitations: list[str] = []
    llm_explanation: Optional[LLMExplanation] = None
    evidence: list[dict[str, Any]] = []
    provenance: Optional[AnalysisProvenance] = None
