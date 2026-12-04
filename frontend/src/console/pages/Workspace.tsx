import { useWorkspaceWorkflow } from '../services/useWorkspaceWorkflow';
import { PytestResults } from '../components/PytestResults';
import React from 'react';
import {
  TerminalSquare,
  Sparkles,
  Play,
  CheckCircle2,
  Clock,
  Layers,
  FileCode,
  Check,
  X,
  FileText,
  AlertCircle,
  Cpu,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  GitPullRequest
} from 'lucide-react';
import { CloudAssistanceOption, CloudAssistanceResult } from '../components/CloudAssistance';

interface WorkspaceProps {
  selectedRepoId: string;
}

export const Workspace: React.FC<WorkspaceProps> = ({ selectedRepoId }) => {
  const {
    prompt, setPrompt, useCloud, setUseCloud, executing, retrievalMode, setRetrievalMode,
    initialPhases, analysisResult, steps, selectedEvidence, setSelectedEvidence, approvalStatus, proposedDiff,
    activeTab, setActiveTab, error, deciding, decide, handleRunTask,
  } = useWorkspaceWorkflow(selectedRepoId);
  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-workspace-line">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
            <TerminalSquare className="w-6 h-6 rm-accent dark:text-workspace-accent" />
            <span>Engineering Workspace</span>
          </h1>
          <p className="text-sm rm-muted dark:text-workspace-secondary mt-1">
            Execute multi-agent workflows to query repository structure, analyze changes, and generate verified code.
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs">
          <span className="rm-muted dark:text-workspace-secondary font-medium">Retrieval Mode:</span>
          <select
            value={retrievalMode}
            onChange={(e: any) => setRetrievalMode(e.target.value)}
            className="bg-white dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line text-slate-800 dark:text-workspace-ink rounded-xl px-3 py-1.5 text-xs focus:outline-none shadow-xs"
          >
            <option value="hybrid">Hybrid (Vector + Knowledge Graph)</option>
            <option value="vector">Vector Only (FAISS Embeddings)</option>
            <option value="graph">Graph Only (Dependency Graph)</option>
          </select>
        </div>
      </div>

      {/* Natural Language Prompt Input Bar */}
      <div className="vercel-card p-5">
        <form onSubmit={handleRunTask} className="space-y-3">
          <div className="relative">
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. How is the repository ingestion pipeline structured, and what handles Tree-sitter AST extraction? Or: Fix the bare except clause in the reviewer agent..."
              className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl p-3.5 text-xs text-slate-900 dark:text-workspace-ink focus:outline-none focus:ring-2 focus:ring-slate-400 font-mono resize-none leading-relaxed"
            />
          </div>

          <CloudAssistanceOption checked={useCloud} onChange={setUseCloud} disabled={executing}
            shared="Shares the question and up to three relevant excerpts with the configured provider." />
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center space-x-2 text-xs rm-muted dark:text-workspace-secondary">
              <Sparkles className="w-4 h-4 rm-accent dark:text-workspace-accent" />
              <span>Orchestrates 6 specialized analysis agents in isolated sequence</span>
            </div>

            <div className="flex items-center space-x-3">
              <button
                type="submit"
                disabled={executing || deciding || prompt.trim().length < 3}
                className="btn-primary"
              >
                {executing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Executing Workflow...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Run Workflow</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Workspace Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Multi-Agent Execution Stepper */}
        <div className="vercel-card p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
              <Cpu className="w-4 h-4 rm-accent dark:text-workspace-accent" />
              <span>Multi-Agent Fleet Pipeline</span>
            </h3>
            <span className="text-xs font-semibold rm-muted">
              {steps.filter(s => s.status === 'success').length}/{steps.length || 6} Done
            </span>
          </div>

          <div className="space-y-3">
            {(steps.length > 0 ? steps : initialPhases.map(p => ({ ...p, status: 'pending' as const }))).map((s, idx) => (
              <div
                key={s.id}
                className={`p-3 rounded-xl border transition-all text-xs ${
                  s.status === 'running'
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
                    : s.status === 'success'
                    ? 'bg-slate-50 dark:bg-workspace-raised border-slate-200 dark:border-workspace-line text-slate-700 dark:text-workspace-secondary'
                    : s.status === 'failed'
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-white dark:bg-workspace-surface border-slate-100 dark:border-workspace-line rm-muted'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center space-x-2 font-semibold">
                    <span className="w-4 h-4 rounded-full bg-slate-200 dark:bg-workspace-surface flex items-center justify-center text-[10px] text-slate-700 dark:text-workspace-ink font-mono">
                      {idx + 1}
                    </span>
                    <span className="text-slate-900 dark:text-workspace-ink">{s.phase}</span>
                  </div>
                  <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full font-semibold ${
                    s.status === 'running' ? 'bg-amber-100 text-amber-800 animate-pulse' :
                    s.status === 'success' ? 'bg-emerald-50 text-emerald-700' :
                    s.status === 'failed' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 rm-muted'
                  }`}>
                    {s.status}
                  </span>
                </div>
                <div className="font-mono text-[11px] rm-accent dark:text-workspace-accent">{s.agent}</div>
                <p className="text-[11px] rm-muted dark:text-workspace-secondary mt-1">{s.summary}</p>
                <PytestResults cases={s.cases} output={s.pytestOutput} />
              </div>
            ))}
          </div>
        </div>

        {/* Right 2 Columns: Output, Evidence & Proposed Changes */}
        <div className="lg:col-span-2 vercel-card overflow-hidden flex flex-col">
          {/* Sub tabs */}
          <div className="p-3 bg-slate-50/80 dark:bg-workspace-raised border-b border-slate-200 dark:border-workspace-line flex items-center space-x-2 text-xs font-medium">
            <button
              onClick={() => setActiveTab('agent_trace')}
              className={`px-3 py-1.5 rounded-xl transition ${
                activeTab === 'agent_trace'
                  ? 'bg-slate-900 text-white dark:bg-workspace-active dark:text-workspace-ink font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-workspace-secondary hover:text-slate-900'
              }`}
            >
              Synthesis & Agent Findings
            </button>
            <button
              onClick={() => setActiveTab('evidence')}
              className={`px-3 py-1.5 rounded-xl transition ${
                activeTab === 'evidence'
                  ? 'bg-slate-900 text-white dark:bg-workspace-active dark:text-workspace-ink font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-workspace-secondary hover:text-slate-900'
              }`}
            >
              Retrieved Evidence ({analysisResult?.evidence.length ?? 0})
            </button>
            <button
              onClick={() => setActiveTab('diff')}
              className={`px-3 py-1.5 rounded-xl transition ${
                activeTab === 'diff'
                  ? 'bg-slate-900 text-white dark:bg-workspace-active dark:text-workspace-ink font-semibold shadow-xs'
                  : 'text-slate-600 dark:text-workspace-secondary hover:text-slate-900'
              }`}
            >
              Proposed Changes & Approval
            </button>
          </div>

          <div className="p-6 flex-1 overflow-y-auto">
            {/* Tab 1: Synthesis & Findings */}
            {activeTab === 'agent_trace' && (
              <div className="space-y-4">
                {executing ? (
                  <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
                    <RefreshCw className="w-8 h-8 rm-accent animate-spin" />
                    <div className="text-slate-700 dark:text-workspace-ink font-bold text-sm">Agents collaborating on task...</div>
                    <p className="text-xs rm-muted">Querying FAISS vector index and AST knowledge graph</p>
                  </div>
                ) : !analysisResult ? (
                  <div className="py-20 text-center rm-muted text-sm">
                    Enter a task prompt or question above to start the autonomous agent pipeline.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Synthesis Card */}
                    <div className="p-5 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-emerald-700 dark:text-workspace-success flex items-center space-x-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Grounded Multi-Agent Synthesis</span>
                        </span>
                        <span className="font-mono rm-muted text-xs">
                          Model: {analysisResult.model_used || 'hybrid-retriever'}
                        </span>
                      </div>
                      <div className="text-sm text-slate-800 dark:text-workspace-ink leading-relaxed font-normal whitespace-pre-line">
                        {analysisResult.answer}
                      </div>
                      <CloudAssistanceResult explanation={analysisResult.llm_explanation} />
                      {analysisResult.degraded && (
                        <div className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                          <strong>Degraded Notice:</strong> {analysisResult.degradation_reason}
                        </div>
                      )}
                    </div>

                    {/* Agent Key Findings */}
                    <div>
                      <h4 className="text-xs font-semibold rm-muted uppercase tracking-wider mb-2">
                        Referenced Source Locations
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {analysisResult.evidence.slice(0, 4).map((ev, i) => (
                          <div
                            key={i}
                            onClick={() => {
                              setSelectedEvidence(ev);
                              setActiveTab('evidence');
                            }}
                            className="p-3 bg-[var(--ui-raised)] border border-[var(--ui-line)] rounded-lg hover:border-brand-500/50 cursor-pointer transition text-xs space-y-1"
                          >
                            <div className="font-mono rm-ink font-semibold truncate">
                              {ev.file_path}
                            </div>
                            <div className="flex items-center justify-between text-[11px] rm-muted">
                              <span>Symbol: {ev.symbol || 'file-level'}</span>
                              <span>Lines {ev.start_line}-{ev.end_line}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Evidence Drawer */}
            {activeTab === 'evidence' && (
              <div className="space-y-4">
                {!analysisResult || analysisResult.evidence.length === 0 ? (
                  <div className="py-12 text-center rm-muted text-xs">No evidence items available.</div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {analysisResult.evidence.map((ev, idx) => (
                        <button
                          key={idx}
                          onClick={() => setSelectedEvidence(ev)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-mono transition border ${
                            selectedEvidence === ev
                              ? 'bg-[var(--ui-active)] border-[var(--ui-accent)] rm-ink'
                              : 'bg-[var(--ui-raised)] border-[var(--ui-line)] rm-ink'
                          }`}
                        >
                          {ev.file_path.split('/').pop()} {ev.symbol ? `(${ev.symbol})` : ''}
                        </button>
                      ))}
                    </div>

                    {selectedEvidence && (
                      <div className="bg-[var(--ui-raised)] border border-[var(--ui-line)] rounded-xl p-4 space-y-2 font-mono text-xs">
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--ui-line)] rm-muted">
                          <span>{selectedEvidence.file_path}</span>
                          <span>Relevance: {selectedEvidence.relevance_score == null ? 'Unavailable' : (selectedEvidence.relevance_score * 100).toFixed(0) + '%'}</span>
                        </div>
                        <pre className="rm-ink overflow-x-auto whitespace-pre-wrap leading-relaxed">
                          {selectedEvidence.content || '// Code snippet excerpt'}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Proposed Changes & Human Approval */}
            {activeTab === 'diff' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3 bg-[var(--ui-raised)] rounded-xl border border-[var(--ui-line)]">
                  <div className="flex items-center space-x-2">
                    <GitPullRequest className="w-4 h-4 rm-accent" />
                    <span className="text-xs font-semibold rm-ink">Synthesized Proposed Patch</span>
                  </div>

                  <div className="flex items-center space-x-2">
                    {approvalStatus === 'pending' ? (
                      <>
                        <button
                          disabled={deciding || !proposedDiff || executing} onClick={() => void decide('approve')}
                          className="flex items-center space-x-1 px-3 py-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded transition"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve Changes</span>
                        </button>
                        <button
                          disabled={deciding || !proposedDiff || executing} onClick={() => void decide('reject')}
                          className="flex items-center space-x-1 px-3 py-1 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded transition"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </>
                    ) : (
                      <span className={`px-2.5 py-0.5 rounded text-xs font-bold uppercase font-mono ${
                        approvalStatus === 'approved' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                      }`}>
                        {approvalStatus}
                      </span>
                    )}
                  </div>
                </div>

                {/* Diff Viewer */}
                {proposedDiff ? (
                  <div className="bg-[var(--ui-raised)] border border-[var(--ui-line)] rounded-xl p-4 font-mono text-xs overflow-x-auto leading-relaxed">
                    <pre className="rm-ink whitespace-pre-wrap">{proposedDiff}</pre>
                  </div>
                ) : (
                  <div className="bg-[var(--ui-raised)] border border-dashed border-[var(--ui-line)] rounded-xl p-8 text-center text-xs rm-muted space-y-2">
                    <div className="font-semibold rm-muted">No modification patch proposed</div>
                    <p className="max-w-md mx-auto rm-muted">
                      A workflow can return findings without proposing edits. 
                      Review the Synthesis &amp; Agent Findings tab for referenced file symbols and analysis.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
