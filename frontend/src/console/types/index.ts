export type ServiceStatusType = 'available' | 'unavailable' | 'degraded' | 'not_configured';

export interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  environment: string;
  timestamp: string;
  services: {
    database?: ServiceStatusType;
    neo4j?: ServiceStatusType;
    docker_sandbox?: ServiceStatusType;
    llm?: ServiceStatusType;
    github?: ServiceStatusType;
    [key: string]: ServiceStatusType | undefined;
  };
}

export type CapabilityStatusType = 'available' | 'experimental' | 'heuristic' | 'trained' | 'unavailable' | 'blocked';

export interface ModelCapability {
  name: string;
  status: CapabilityStatusType;
  availability: ServiceStatusType;
  method?: string;
  readiness_detail?: string;
  version?: string;
  description: string;
  limitations: string[];
  engine_type?: string;
  supported_languages?: string[];
  data_requirements?: string[];
  evaluation_metrics?: Record<string, number>;
  last_execution?: string | null;
}

export interface CapabilitiesResponse {
  models: ModelCapability[];
  agents: string[];
  services: Record<string, ServiceStatusType>;
  supported_languages: string[];
  llm_configuration?: { provider: string; model: string } | null;
}

export interface LLMExplanation {
  status: 'completed' | 'unavailable' | 'not_configured';
  provider?: string | null;
  model?: string | null;
  text?: string | null;
}

export type RepositorySource = 'local' | 'git_url' | 'github';
export type RepositoryStatus = 'registered' | 'indexing' | 'indexed' | 'index_failed' | 'stale' | 'removed';

export interface RepositoryItem {
  id: string;
  name: string;
  source: RepositorySource;
  path?: string;
  url?: string;
  branch?: string;
  description?: string;
  status: RepositoryStatus;
  last_indexed_commit?: string;
  file_count: number;
  symbol_count: number;
  language_distribution: Record<string, number>;
  created_at: string;
  updated_at?: string;
  index_errors?: string[];
  has_access_token?: boolean;
  is_demo?: boolean;
}

export interface RepositoryListResponse {
  repositories: RepositoryItem[];
  total: number;
}

export interface RepositoryCreateRequest {
  name: string;
  source: RepositorySource;
  path?: string;
  url?: string;
  branch?: string;
  description?: string;
  access_token?: string;
}

export interface RepositoryUpdateRequest {
  name?: string;
  description?: string;
  branch?: string;
  access_token?: string;
  url?: string;
  path?: string;
}

export interface RepositoryFileItem {
  id: string;
  path: string;
  language?: string;
  file_type: string;
  size_bytes: number;
  line_count: number;
  symbol_count: number;
  parse_error?: string;
  indexed_at_commit?: string;
  created_at: string;
}

export interface RepositoryFilesResponse {
  repository_id: string;
  files: RepositoryFileItem[];
  total: number;
}

export interface RepositorySummary {
  id: string;
  name: string;
  file_count: number;
  symbol_count: number;
  language_distribution: Record<string, number>;
  module_count: number;
  test_file_count: number;
  parse_errors: number;
  last_indexed_commit?: string;
  dependency_hotspots: string[];
  index_status: string;
  index_job_id?: string | null;
  indexed_at?: string | null;
  metric_version: string;
  metric_definitions: Record<string, { unit: string; definition: string; denominator: string | null }>;
}

export interface ArchitectureNode {
  id: string;
  label: string;
  properties: Record<string, any>;
}

export interface ArchitectureEdge {
  source_id: string;
  target_id: string;
  relationship: string;
  properties: Record<string, any>;
}

export interface ArchitectureStatistics {
  total_nodes: number;
  total_edges: number;
  node_counts_by_type: Record<string, number>;
  edge_counts_by_type: Record<string, number>;
}

export interface RepositoryArchitectureResponse {
  repository_id: string;
  graph_state?: 'ready' | 'indexing' | 'reindex_required' | 'empty' | string;
  indexed_commit?: string | null;
  index_status?: string;
  index_job_id?: string | null;
  indexed_at?: string | null;
  metric_version?: string;
  metric_definitions?: Record<string, { unit?: string | null; definition?: string | null; denominator?: string | null }>;
  graph_depth_limit?: number;
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
  statistics: ArchitectureStatistics;
}

export interface RepositoryGitInsights {
  is_git_repository: boolean;
  source: 'local_git' | 'github_api' | 'unavailable';
  total_commits: number;
  sampled_commits: number;
  total_contributors: number;
  contributors_truncated: boolean;
  github?: { full_name?: string; html_url?: string; description?: string; default_branch?: string; stars?: number; forks?: number; open_issues?: number; watchers?: number; created_at?: string; updated_at?: string; pushed_at?: string; homepage?: string; topics?: string[]; license?: string } | null;
  first_commit_date?: string | null;
  latest_commit_date?: string | null;
  active_branches: string[];
  contributors: Array<{ name: string; email?: string | null; commit_count: number; first_commit_date?: string | null; last_commit_date?: string | null }>;
  recent_commits: Array<{ commit_sha: string; short_sha: string; author_name: string; author_email?: string | null; date: string; message: string; files_changed?: number | null; insertions?: number | null; deletions?: number | null }>;
  monthly_activity: Array<{ month: string; commits: number }>;
  churn_hotspots: Array<{ file_path: string; change_count: number }>;
}

export interface JobResponse {
  job_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  created_at: string;
  updated_at?: string;
  progress?: number;
  error?: string;
}

export interface EvidenceItem {
  file_path: string;
  symbol?: string;
  start_line?: number;
  end_line?: number;
  content?: string;
  relevance_score?: number;
  retrieval_method?: string;
}

export interface AnalysisResponse {
  llm_explanation?: LLMExplanation | null;
  id: string;
  repository_id: string;
  question: string;
  answer?: string;
  evidence: EvidenceItem[];
  retrieval_mode: string;
  degraded: boolean;
  degradation_reason?: string;
  model_used?: string;
  created_at: string;
}

export interface PatchAnalysisResponse {
  provenance?: AnalysisProvenance | null;
  probabilities?: [number, number] | null;
  model_name: string;
  model_version: string;
  status: string;
  confidence?: number;
  prediction: string;
  is_heuristic: boolean;
  method: string;
  features: {
    lines_added?: number;
    lines_deleted?: number;
    hunk_count?: number;
    files_changed?: number;
    test_files_changed?: boolean;
    doc_files_changed?: boolean;
    entropy?: number;
    [key: string]: any;
  };
  evidence: Array<Record<string, any>>;
  warnings: string[];
}

export interface BugCandidate {
  location: string;
  description: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  confidence: number;
  evidence: string[];
  is_hypothesis: boolean;
  rule_id: string;
}

export interface BugAnalysisResponse {
  provenance?: AnalysisProvenance | null;
  llm_explanation?: LLMExplanation | null;
  model_name: string;
  model_version: string;
  status: string;
  confidence?: number;
  candidates: BugCandidate[];
  recommended_verification: string[];
  evidence: Array<Record<string, any>>;
}

export interface ImpactAnalysisResponse {
  provenance?: AnalysisProvenance | null;
  model_name: string;
  model_version: string;
  status: string;
  confidence?: number;
  changed_files: Array<{ path: string; change_type?: string }>;
  affected_files: Array<{ path: string; reason?: string; depth?: number }>;
  affected_tests: string[];
  impact_summary: string;
  signals_used: string[];
}

export interface ArchitectureAnalysisResponse {
  provenance?: AnalysisProvenance | null;
  model_name: string;
  model_version: string;
  status: string;
  confidence?: number;
  modules: Array<{ name: string; file_count?: number; symbols?: number }>;
  circular_dependencies: string[][];
  hotspots: Array<{ file: string; degree: number; centrality?: number }>;
  isolated_modules: string[];
  layer_violations: Array<{ from?: string; to?: string; violation?: string; source?: string; target?: string; reason?: string }>;
  structural_concerns: Array<{ title?: string; severity: string; description: string; concern_type?: string; affected_components?: string[] }>;
  levels?: Array<{ level: number; name: string; description: string; mermaid_diagram: string }>;
  recommendations?: Array<{
    id: string;
    title: string;
    severity: string;
    category: string;
    problem: string;
    evidence: string[];
    affected_components: string[];
    suggested_action: string;
    expected_benefit: string;
    trade_offs?: string;
    effort_category: string;
    validation_steps: string[];
  }>;
  overall_health_score?: number | null;
}

export interface RiskAnalysisResponse {
  provenance?: AnalysisProvenance | null;
  llm_explanation?: LLMExplanation | null;
  model_name: string;
  model_version: string;
  status: string;
  confidence?: number;
  score: number;
  category: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  signals: {
    patch_size?: number;
    centrality?: number;
    churn?: number;
    complexity?: number;
    test_coverage?: number;
    bug_history?: number;
    security_risk?: number;
    [key: string]: any;
  };
  is_heuristic: boolean;
  limitations: string[];
  evidence: Array<Record<string, any>>;
}

export interface AnalysisProvenance {
  engine: string;
  engine_version: string;
  source_scope: string;
  repository_id?: string | null;
  indexed_commit?: string | null;
  index_status?: string | null;
  index_job_id?: string | null;
  indexed_at?: string | null;
  source_locations: string[];
}

export interface WorkflowCreateRequest {
  repository_id: string;
  request: string;
  max_steps?: number;
  timeout_seconds?: number;
}

export interface WorkflowStep {
  step_number: number;
  phase: string;
  agent_name: string;
  status: 'pending' | 'running' | 'success' | 'failed' | 'degraded';
  summary: string;
  details?: Record<string, any>;
  timestamp: string;
}

export interface WorkflowDetailResponse {
  id: string;
  repository_id: string;
  request: string;
  status: string;
  steps_executed: number;
  plan?: Record<string, any>;
  agent_outputs?: Record<string, any>;
  proposed_changes?: {
    tests?: Array<{ test_path: string; code: string; target_file: string }>;
    target_files?: string[];
    diff?: string;
    diff_text?: string;
  };
  verification_results?: {
    status: string;
    tests_executed: number;
    passed: boolean;
    test_summary?: {
      passed: number; failed: number; skipped: number; errors: number;
      cases?: Array<{ id: string; outcome: string }>;
    };
    output_log?: string;
    error_message?: string;
    environment?: string;
    output?: string;
    exit_code?: number;
  };
  approval_status?: 'pending' | 'approved' | 'rejected';
  report?: Record<string, any>;
  created_at: string;
  updated_at?: string;
  completed_at?: string;
}

export interface ReviewFinding {
  id: string;
  file: string;
  line_number: number;
  severity: 'critical' | 'high' | 'medium' | 'low';
  category: string;
  title: string;
  description: string;
  suggestion: string;
  provenance?: {
    pull_request_number?: number | null;
    pull_request_url?: string | null;
    indexed_commit?: string | null;
    checkout_base_commit?: string | null;
    impact_analysis_id?: string | null;
    verification_run_id?: string | null;
    verification_status?: string | null;
  };
}

export type ReviewFeedbackOutcome = 'useful' | 'incorrect' | 'needs_context';

export interface ReviewResponse {
  id: string;
  diff_text: string;
  status: string;
  findings: ReviewFinding[];
  approval_recommendation: 'APPROVE' | 'APPROVE_WITH_COMMENTS' | 'REJECT' | 'REVIEW_REQUIRED';
  review_mode?: 'source' | 'diff';
  file_path?: string;
  warnings?: string[];
  patch_prediction?: string;
  risk_score?: number;
  risk_category?: string;
  evidence?: Array<Record<string, any>>;
  provenance?: {
    pull_request_number?: number | null;
    pull_request_url?: string | null;
    indexed_commit?: string | null;
    checkout_base_commit?: string | null;
    verification_run_id?: string | null;
  };
  impact_analysis?: {
    id: string;
    model_name: string;
    model_version: string;
    status: string;
    impact_summary: string;
    changed_files: Array<{ path: string }>;
    affected_files: Array<{ path: string; relationship_type: string; distance: number }>;
    affected_tests: string[];
  } | null;
  verification_evidence?: {
    run_id: string;
    status: string;
    passed: boolean;
    attempts_count: number;
    test_summary: Record<string, unknown>;
    created_at?: string | null;
  } | null;
  created_at: string;
}

export interface TestGenerationResponse {
  primary_test_path: string;
  primary_test_code: string;
  generated_tests: Array<{ test_path: string; code: string; target_file: string }>;
  findings: Array<{ symbol: string; test_function: string; target_file: string }>;
}

export interface VerificationResult {
  verification_id: string;
  status: 'PASSED' | 'FAILED' | 'BLOCKED' | 'ERROR';
  exit_code: number | null;
  duration_seconds: number;
  output: string;
  tests_passed: number;
  tests_failed: number;
  docker_active: boolean;
}

export interface VerificationRunSummary {
  id: string;
  status: string;
  passed: boolean;
  attempts_count: number;
  test_summary: Record<string, unknown>;
  created_at?: string | null;
}

export interface ProjectHealthReport {
  project_id: string;
  repositories: number;
  source_files: number;
  ast_symbols: number;
  overall_score: number | null;
  radar_metrics: Record<string, number | null>;
  defect_to_feature_ratio: number | null;
  test_health_trends: Array<{ month: string; coverage: number; passing: number }>;
  risk_distribution: Record<string, number>;
  recent_hotspots: Array<{ path: string; risk: number; churn: number }>;
}

export interface DatabaseEntity {
  class_name: string;
  table_name: string;
  file_path: string;
  docstring?: string;
  is_association_table?: boolean;
  columns: Array<{
    name: string;
    data_type: string;
    primary_key: boolean;
    nullable: boolean;
    foreign_key?: string;
    unique: boolean;
  }>;
  relationships: Array<{
    name: string;
    target_entity: string;
    cardinality: string;
    back_populates?: string;
  }>;
}

export interface DatabaseSchemaResult {
  entities: DatabaseEntity[];
  mermaid_er: string;
  tables_count: number;
  relationships_count: number;
  has_database_schema: boolean;
}

export interface ApiEndpointItem {
  method: string;
  path: string;
  handler_name: string;
  file_path: string;
  start_line: number;
  end_line: number;
  summary?: string;
  docstring?: string;
  parameters: string[];
  response_model?: string;
  tags: string[];
  calls_services: string[];
  reads_writes_db: boolean;
}

export interface ApiRouteCatalog {
  endpoints: ApiEndpointItem[];
  total_endpoints: number;
  methods_distribution: Record<string, number>;
  tag_groups: Record<string, ApiEndpointItem[]>;
  workflow_sequence_diagram: string;
}

export interface ComprehensiveRepositoryReport {
  repository_id: string;
  repository_name: string;
  generated_at: string;
  metric_version: string;
  metric_definitions: Record<string, { unit: string; definition: string; denominator: string | null }>;
  executive_summary: {
    repository_name: string;
    repository_id: string;
    snapshot_date: string;
    project_purpose: string;
    primary_language: string;
    technologies: string[];
    architecture_style: string;
    overall_health_score: number | null;
    total_files: number;
    total_symbols: number;
    total_lines: number;
    total_commits: number;
    total_contributors: number;
    key_findings_summary: string[];
    top_recommendations: string[];
    strengths: string[];
    risks: string[];
  };
  inventory: {
    total_files: number;
    source_files_count: number;
    test_files_count: number;
    config_files_count: number;
    doc_files_count: number;
    language_distribution: Record<string, number>;
    dependencies: string[];
    major_entry_points: string[];
    directory_tree_sample: string[];
  };
  architecture: {
    system_architecture_diagram: string;
    levels: Array<{ level: number; name: string; description: string; mermaid_diagram: string }>;
    components_summary: Array<Record<string, any>>;
  };
  module_dependencies: {
    module_dependency_diagram: string;
    circular_dependencies: string[][];
    hotspots: Array<Record<string, any>>;
    isolated_modules: string[];
    layer_violations: Array<Record<string, any>>;
  };
  workflows: {
    sequence_diagram: string;
    detected_workflows: Array<{ name: string; trigger: string; flow: string }>;
  };
  database_er: {
    has_schema: boolean;
    tables_count: number;
    relationships_count: number;
    mermaid_er_diagram: string;
    entities: DatabaseEntity[];
  };
  api_catalog: {
    total_endpoints: number;
    methods_distribution: Record<string, number>;
    endpoints: ApiEndpointItem[];
  };
  configuration: {
    total_settings: number;
    secret_keys_count: number;
    config_sources: string[];
    settings: Array<{ key: string; source: string; default_value?: string; is_secret: boolean; is_required: boolean }>;
    config_flow_diagram: string;
  };
  git_analytics: {
    is_git_repo: boolean;
    total_commits: number;
    total_contributors: number;
    first_commit_date?: string;
    latest_commit_date?: string;
    contributors: Array<{ name: string; email?: string; commit_count: number }>;
    monthly_activity: Array<{ month: string; commits: number }>;
    churn_hotspots: Array<{ file_path: string; change_count: number }>;
  };
  code_quality: {
    maintainability_score: number | null;
    test_ratio: number;
    symbols_per_file: number;
    parse_errors_count: number;
  };
  review_feedback: {
    feedback_version: string;
    reviews_with_feedback: number;
    findings_total: number;
    votes_total: number;
    outcome_counts: Record<'useful' | 'incorrect' | 'needs_context', number>;
    interpretation: string;
  };
  security: {
    secrets_audited_count: number;
    secrets_flagged_count: number;
    observations: string[];
  };
  roadmap: {
    recommendations: Array<{
      id: string;
      title: string;
      severity: string;
      category: string;
      problem: string;
      suggested_action: string;
      expected_benefit: string;
      trade_offs?: string;
      effort_category: string;
      validation_steps: string[];
    }>;
    short_term_priorities: string[];
    medium_term_priorities: string[];
    long_term_priorities: string[];
  };
  limitations: {
    observed_capabilities: string[];
    inferred_capabilities: string[];
    unavailable_capabilities: string[];
    known_limitations: string[];
  };
}
