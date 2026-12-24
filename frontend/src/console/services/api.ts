import {
  HealthResponse,
  CapabilitiesResponse,
  RepositoryItem,
  RepositoryListResponse,
  RepositoryCreateRequest,
  RepositorySummary,
  RepositoryArchitectureResponse,
  RepositoryGitInsights,
  JobResponse,
  AnalysisResponse,
  PatchAnalysisResponse,
  BugAnalysisResponse,
  ImpactAnalysisResponse,
  ArchitectureAnalysisResponse,
  RiskAnalysisResponse,
  WorkflowCreateRequest,
  WorkflowDetailResponse,
  ReviewResponse,
  ReviewFeedbackOutcome,
  TestGenerationResponse,
  VerificationResult,
  VerificationRunSummary,
  ProjectHealthReport,
  RepositoryFileItem,
  RepositoryFilesResponse,
  RepositoryUpdateRequest,
  DatabaseSchemaResult,
  ApiRouteCatalog,
  ComprehensiveRepositoryReport,
} from '../types';

import { API_BASE, fetchJson, request } from './transport';

interface VerificationRun {
  run_id: string;
  status: VerificationResult['status'];
  iterations: {exit_code?: number; duration_seconds: number; status: string}[];
  test_summary: {passed?: number; failed?: number};
  output_log?: string;
  error_message?: string;
}

function verificationResult(run: VerificationRun): VerificationResult {
  const last = run.iterations[run.iterations.length - 1];
  return {
    verification_id: run.run_id, status: run.status,
    exit_code: (last?.status === 'COMPLETED' || last?.status === 'FAILED') ? last.exit_code ?? null : null,
    duration_seconds: run.iterations.reduce((sum, item) => sum + item.duration_seconds, 0),
    output: run.output_log || run.error_message || run.status,
    tests_passed: run.test_summary.passed ?? 0, tests_failed: run.test_summary.failed ?? 0,
    docker_active: (last?.status === 'COMPLETED' || last?.status === 'FAILED'),
  };
}

// The toolbar, status banner and overview share a health probe on initial mount.
let pendingHealth: Promise<HealthResponse> | undefined;
let pendingCapabilities: Promise<CapabilitiesResponse> | undefined;

export const api = {
  // 1. Health & Capabilities
  health: {
    getHealth: async (): Promise<HealthResponse> => {
      return pendingHealth ??= fetchJson<HealthResponse>('/health').finally(() => { pendingHealth = undefined; });
    },
    getCapabilities: async (): Promise<CapabilitiesResponse> => {
      return pendingCapabilities ??= fetchJson<CapabilitiesResponse>('/capabilities').finally(() => { pendingCapabilities = undefined; });
    },
  },

  // 2. Repositories
  repositories: {
    pullRequestDiff: async (id: string, number: number): Promise<{repository_id: string; number: number; diff: string}> => {
      return fetchJson(`/repositories/${encodeURIComponent(id)}/pull-requests/${number}/diff`);
    },
    preflight: async (data: {url: string; branch?: string; access_token?: string}): Promise<{
      repository: string; branch: string; primary_language: string | null;
      size_kb: number; private: boolean; warnings: string[];
    }> => fetchJson('/repositories/preflight', {method: 'POST', body: JSON.stringify(data)}),
    workspace: async (id: string, file: string, mode: string, kind: string, signal?: AbortSignal): Promise<import('../components/RepositorySource').WorkspaceSource> => {
      return fetchJson(`/repositories/${encodeURIComponent(id)}/workspace?${new URLSearchParams({file, mode, kind})}`, { signal });
    },
    list: async (): Promise<RepositoryListResponse> => {
      return fetchJson<RepositoryListResponse>('/repositories');
    },
    create: async (data: RepositoryCreateRequest): Promise<RepositoryItem> => {
      return fetchJson<RepositoryItem>('/repositories', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
    get: async (id: string): Promise<RepositoryItem> => {
      return fetchJson<RepositoryItem>(`/repositories/${id}`);
    },
    index: async (id: string): Promise<JobResponse> => {
      return fetchJson<JobResponse>(`/repositories/${id}/index`, {
        method: 'POST',
      });
    },
    status: async (id: string): Promise<{ repository_id: string; name: string; status: string; file_count: number; symbol_count: number; latest_job?: {status: string; progress: number; error?: string}; latest_index_job?: {id?: string; status: string; progress: number | null; error?: string | null} | null; pipeline?: Record<string,string | null>; workflow_status?: string | null }> => {
      return fetchJson(`/repositories/${id}/status`);
    },
    summary: async (id: string): Promise<RepositorySummary> => {
      return fetchJson<RepositorySummary>(`/repositories/${id}/summary`);
    },
    architecture: async (id: string): Promise<RepositoryArchitectureResponse> => {
      return fetchJson<RepositoryArchitectureResponse>(`/repositories/${id}/architecture`);
    },
    downloadArchitecture: async (id: string): Promise<void> => {
      const res = await request(`/repositories/${encodeURIComponent(id)}/architecture/export`);
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `repomind-architecture-${id}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    gitInsights: async (id: string): Promise<RepositoryGitInsights> => {
      return fetchJson<RepositoryGitInsights>(`/repositories/${encodeURIComponent(id)}/git-insights`);
    },
    files: async (id: string): Promise<RepositoryFilesResponse> => {
      return fetchJson<RepositoryFilesResponse>(`/repositories/${id}/files`);
    },
    erDiagram: async (id: string): Promise<DatabaseSchemaResult> => {
      return fetchJson<DatabaseSchemaResult>(`/repositories/${id}/er-diagram`);
    },
    routes: async (id: string): Promise<ApiRouteCatalog> => {
      return fetchJson<ApiRouteCatalog>(`/repositories/${id}/routes`);
    },
    update: async (id: string, data: RepositoryUpdateRequest): Promise<RepositoryItem> => {
      return fetchJson<RepositoryItem>(`/repositories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
    },
    retryIndex: async (id: string, data?: { access_token?: string; branch?: string }): Promise<JobResponse> => {
      return fetchJson<JobResponse>(`/repositories/${id}/index`, {
        method: 'POST',
        body: data ? JSON.stringify(data) : undefined,
      });
    },
    delete: async (id: string): Promise<void> => {
      await fetchJson<void>(`/repositories/${id}`, {
        method: 'DELETE',
      });
    },
  },

  // 3. Analysis
  analysis: {
    ask: async (params: { repository_id: string; question: string; retrieval_mode?: string; top_k?: number; use_llm?: boolean }): Promise<AnalysisResponse> => {
      return fetchJson<AnalysisResponse>('/analysis/ask', {
        method: 'POST',
        body: JSON.stringify({
          repository_id: params.repository_id,
          question: params.question,
          retrieval_mode: params.retrieval_mode === 'vector' ? 'vector_only' : params.retrieval_mode === 'graph' ? 'graph_only' : params.retrieval_mode || 'hybrid',
          top_k: params.top_k || 5,
          use_llm: params.use_llm,
        }),
      });
    },
    get: async (analysisId: string): Promise<AnalysisResponse> => {
      return fetchJson<AnalysisResponse>(`/analysis/${analysisId}`);
    },
  },

  // 4. Intelligence
  intelligence: {
    patch: async (diffText: string): Promise<PatchAnalysisResponse> => {
      return fetchJson<PatchAnalysisResponse>('/intelligence/patch', {
        method: 'POST',
        body: JSON.stringify({ diff_text: diffText }),
      });
    },
    bugAnalysis: async (data: {
      code_snippet: string;
      function_context?: string;
      error_message?: string;
      test_failures?: string[];
      use_llm?: boolean;
    }): Promise<BugAnalysisResponse> => {
      return fetchJson<BugAnalysisResponse>('/intelligence/bug-analysis', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
    impact: async (data: { diff_text: string; repository_id?: string }): Promise<ImpactAnalysisResponse> => {
      return fetchJson<ImpactAnalysisResponse>('/intelligence/impact', {
        method: 'POST',
        body: JSON.stringify({
          diff_text: data.diff_text,
          repository_id: data.repository_id,
        }),
      });
    },
    architecture: async (repository_id: string): Promise<ArchitectureAnalysisResponse> => {
      return fetchJson<ArchitectureAnalysisResponse>('/intelligence/architecture', {
        method: 'POST',
        body: JSON.stringify({ repository_id }),
      });
    },
    risk: async (data: {
      diff_text?: string;
      repository_id?: string;
      dependency_centrality?: number;
      churn_score?: number;
      complexity_score?: number;
      bug_history_score?: number;
      use_llm?: boolean;
    }): Promise<RiskAnalysisResponse> => {
      return fetchJson<RiskAnalysisResponse>('/intelligence/risk', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
  },

  // 5. Workflows
  workflows: {
    create: async (data: WorkflowCreateRequest): Promise<{ workflow_id: string; repository_id: string; status: string; created_at: string }> => {
      return fetchJson('/workflows', { method: 'POST', body: JSON.stringify(data) });
    },
    get: (workflowId: string): Promise<WorkflowDetailResponse> => fetchJson('/workflows/' + workflowId),
    cancel: (workflowId: string): Promise<{ success: boolean; workflow_id: string }> =>
      fetchJson('/workflows/' + workflowId + '/cancel', { method: 'POST' }),
  },

  // 6. Reviews & Verification
  reviews: {
    submitReview: async (diffText: string, repositoryId?: string, filePath?: string, pullRequestNumber?: number, verificationRunId?: string): Promise<ReviewResponse> => {
      return fetchJson<ReviewResponse>('/reviews', {
        method: 'POST',
        body: JSON.stringify({ diff_text: diffText, repository_id: repositoryId, file_path: filePath, pull_request_number: pullRequestNumber, verification_run_id: verificationRunId }),
      });
    },
    submitFeedback: async (reviewId: string, findingId: string, outcome: ReviewFeedbackOutcome): Promise<{review_id: string; finding_id: string; outcome: ReviewFeedbackOutcome}> => {
      return fetchJson(`/reviews/${reviewId}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ finding_id: findingId, outcome }),
      });
    },
    generateTest: async (targetFile: string, snippet?: string, repositoryId?: string, targetSymbol?: string, behaviorCases?: unknown[]): Promise<TestGenerationResponse> => {
      return fetchJson<TestGenerationResponse>('/tests/generate', {
        method: 'POST',
        body: JSON.stringify({ target_file: targetFile, code_snippet: snippet, repository_id: repositoryId, target_symbol: targetSymbol, behavior_cases: behaviorCases }),
      });
    },
    runVerification: async (testPath: string, testCode?: string, repositoryId?: string): Promise<VerificationResult> => {
      const testFiles: Record<string, string> = {};
      if (testPath && testCode) {
        testFiles[testPath] = testCode;
      }
      const res = await fetchJson<VerificationRun>('/verification/run', {
        method: 'POST',
        body: JSON.stringify({
          repository_id: repositoryId,
          command: testPath ? `pytest -v ${testPath}` : 'pytest -v',
          test_files: Object.keys(testFiles).length > 0 ? testFiles : undefined,
          max_repair_attempts: 1,
        }),
      });

      return verificationResult(res);
    },
    getVerification: async (id: string): Promise<VerificationResult> => {
      return verificationResult(await fetchJson<VerificationRun>(`/verification/${id}`));
    },
    getSandboxStatus: async (): Promise<{
      docker_installed: boolean;
      desktop_exe_found: boolean;
      daemon_running: boolean;
      sandbox_enabled: boolean;
      memory_limit: string;
      cpu_limit: number;
      message: string;
    }> => {
      return fetchJson('/verification/sandbox-status');
    },
    startDockerDaemon: async (): Promise<{ status: string; message: string }> => {
      return fetchJson('/verification/start-docker-daemon', { method: 'POST' });
    },
    createProposal: (repositoryId: string, diff: string, request: string): Promise<{ proposal_id: string }> =>
      fetchJson('/reviews/proposals', { method: 'POST', body: JSON.stringify({
        repository_id: repositoryId, title: 'Workspace proposal', description: request, diff_text: diff,
      }) }),
    decideProposal: (id: string, action: 'approve' | 'reject'): Promise<{ status: string }> =>
      fetchJson('/reviews/proposals/' + id + '/' + action, { method: 'POST', body: '{}' }),
  },

  // Verification & Sandbox Alias
  verification: {
    listRepositoryRuns: async (repositoryId: string): Promise<VerificationRunSummary[]> =>
      fetchJson(`/verification/repositories/${repositoryId}/runs`),
    getSandboxStatus: async (): Promise<{
      docker_installed: boolean;
      desktop_exe_found: boolean;
      daemon_running: boolean;
      sandbox_enabled: boolean;
      memory_limit: string;
      cpu_limit: number;
      message: string;
    }> => {
      return fetchJson('/verification/sandbox-status');
    },
    startDockerDaemon: async (): Promise<{ status: string; message: string }> => {
      return fetchJson('/verification/start-docker-daemon', { method: 'POST' });
    },
    runVerification: async (testPath: string, testCode?: string, repositoryId?: string): Promise<VerificationResult> => {
      return api.reviews.runVerification(testPath, testCode, repositoryId);
    },
  },

  // 7. Reports
  reports: {
    getHealthReport: async (projectId: string = 'default'): Promise<ProjectHealthReport> => {
      return fetchJson(`/projects/${projectId}/health`);
    },
    getRepoHistory: async (repoId: string): Promise<Array<{ commit: string; message: string; date: string; author: string; changes: number }>> =>
      fetchJson(`/repositories/${repoId}/history`),
    getComprehensiveReport: async (repoId: string): Promise<ComprehensiveRepositoryReport> => {
      return fetchJson<ComprehensiveRepositoryReport>(`/repositories/${repoId}/report`);
    },
    getReportMarkdown: async (repoId: string): Promise<string> => {
      const res = await request(`/repositories/${repoId}/report/markdown`);
      return res.text();
    },
    downloadReportPdf: async (repoId: string, repoName: string): Promise<void> => {
      const res = await request(`/repositories/${encodeURIComponent(repoId)}/report/pdf`);
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `repomind-report-${repoName}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    getReportHtmlUrl: (repoId: string): string => {
      return `${API_BASE}/repositories/${repoId}/report/html`;
    },
  },
};
