from datetime import datetime, timezone
from typing import Any, Optional
from pydantic import BaseModel, Field

from app.parsers.database_schema import DatabaseSchemaResult, EntityDefinition
from app.parsers.api_routes import ApiRouteCatalog, ApiEndpoint
from app.parsers.config_extractor import ConfigAnalysisResult, ConfigSetting
from app.knowledge.git_analyzer import GitHistoryAnalysisResult, GitContributor, FileChurnItem
from app.models.architecture.analyzer import ArchitecturalRecommendation, ArchitecturalConcern, ArchitectureLevelView


class ExecutiveSummary(BaseModel):
    repository_name: str
    repository_id: str
    snapshot_date: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    project_purpose: str = ""
    primary_language: str = "Python"
    technologies: list[str] = Field(default_factory=list)
    architecture_style: str = "Modular Monolith / Tiered Architecture"
    overall_health_score: Optional[float] = None
    total_files: int = 0
    total_symbols: int = 0
    total_lines: int = 0
    total_commits: int = 0
    total_contributors: int = 0
    key_findings_summary: list[str] = Field(default_factory=list)
    top_recommendations: list[str] = Field(default_factory=list)
    strengths: list[str] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)


class RepositoryInventory(BaseModel):
    total_files: int = 0
    source_files_count: int = 0
    test_files_count: int = 0
    config_files_count: int = 0
    doc_files_count: int = 0
    language_distribution: dict[str, int] = Field(default_factory=dict)
    dependencies: list[str] = Field(default_factory=list)
    major_entry_points: list[str] = Field(default_factory=list)
    directory_tree_sample: list[str] = Field(default_factory=list)


class ArchitectureSection(BaseModel):
    system_architecture_diagram: str = ""
    levels: list[ArchitectureLevelView] = Field(default_factory=list)
    components_summary: list[dict[str, Any]] = Field(default_factory=list)


class ModuleDependencySection(BaseModel):
    module_dependency_diagram: str = ""
    circular_dependencies: list[list[str]] = Field(default_factory=list)
    hotspots: list[dict[str, Any]] = Field(default_factory=list)
    isolated_modules: list[str] = Field(default_factory=list)
    layer_violations: list[dict[str, Any]] = Field(default_factory=list)


class WorkflowSection(BaseModel):
    sequence_diagram: str = ""
    detected_workflows: list[dict[str, Any]] = Field(default_factory=list)


class DatabaseSection(BaseModel):
    has_schema: bool = False
    tables_count: int = 0
    relationships_count: int = 0
    mermaid_er_diagram: str = ""
    entities: list[EntityDefinition] = Field(default_factory=list)


class ApiSection(BaseModel):
    total_endpoints: int = 0
    methods_distribution: dict[str, int] = Field(default_factory=dict)
    endpoints: list[ApiEndpoint] = Field(default_factory=list)


class ConfigSection(BaseModel):
    total_settings: int = 0
    secret_keys_count: int = 0
    config_sources: list[str] = Field(default_factory=list)
    settings: list[ConfigSetting] = Field(default_factory=list)
    config_flow_diagram: str = ""


class GitSection(BaseModel):
    is_git_repo: bool = False
    total_commits: int = 0
    total_contributors: int = 0
    first_commit_date: Optional[str] = None
    latest_commit_date: Optional[str] = None
    contributors: list[GitContributor] = Field(default_factory=list)
    monthly_activity: list[dict[str, Any]] = Field(default_factory=list)
    churn_hotspots: list[FileChurnItem] = Field(default_factory=list)


class QualitySection(BaseModel):
    maintainability_score: Optional[float] = None
    test_ratio: float = 0.0
    symbols_per_file: float = 0.0
    parse_errors_count: int = 0


class SecuritySection(BaseModel):
    secrets_audited_count: int = 0
    secrets_flagged_count: int = 0
    observations: list[str] = Field(default_factory=list)


class RoadmapSection(BaseModel):
    recommendations: list[ArchitecturalRecommendation] = Field(default_factory=list)
    short_term_priorities: list[str] = Field(default_factory=list)
    medium_term_priorities: list[str] = Field(default_factory=list)
    long_term_priorities: list[str] = Field(default_factory=list)


class LimitationsSection(BaseModel):
    observed_capabilities: list[str] = Field(default_factory=list)
    inferred_capabilities: list[str] = Field(default_factory=list)
    unavailable_capabilities: list[str] = Field(default_factory=list)
    known_limitations: list[str] = Field(default_factory=list)


class ReviewFeedbackSection(BaseModel):
    feedback_version: str = "review_feedback_v1"
    reviews_with_feedback: int = 0
    findings_total: int = 0
    votes_total: int = 0
    outcome_counts: dict[str, int] = Field(default_factory=lambda: {
        "useful": 0, "incorrect": 0, "needs_context": 0,
    })
    interpretation: str = (
        "Reviewer opinions are product feedback, not confirmed false-positive labels or model accuracy."
    )


class ComprehensiveRepositoryReport(BaseModel):
    repository_id: str
    repository_name: str
    generated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    metric_version: str = "repository_report_v1"
    metric_definitions: dict[str, dict[str, Optional[str]]] = Field(default_factory=dict)
    indexed_commit: Optional[str] = None
    index_status: str = "unknown"
    indexed_at: Optional[str] = None
    executive_summary: ExecutiveSummary
    inventory: RepositoryInventory
    architecture: ArchitectureSection
    module_dependencies: ModuleDependencySection
    workflows: WorkflowSection
    database_er: DatabaseSection
    api_catalog: ApiSection
    configuration: ConfigSection
    git_analytics: GitSection
    code_quality: QualitySection
    security: SecuritySection
    review_feedback: ReviewFeedbackSection = Field(default_factory=ReviewFeedbackSection)
    roadmap: RoadmapSection
    limitations: LimitationsSection
