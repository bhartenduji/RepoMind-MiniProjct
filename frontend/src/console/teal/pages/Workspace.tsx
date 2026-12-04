import { useWorkspaceWorkflow } from '../../services/useWorkspaceWorkflow';
import { PytestResults } from '../../components/PytestResults';
import React from 'react';
import {
  TerminalSquare,
  Sparkles,
  Play,
  CheckCircle2,
  Check,
  X,
  AlertCircle,
  Cpu,
  RefreshCw,
  GitPullRequest
} from 'lucide-react';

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
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#008C87] mb-1">
            <span className="w-2 h-2 rounded-full bg-[#008C87]" />
            <span>MULTI-AGENT REASONING // WORKSPACE STUDIO</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#102033] flex items-center space-x-2">
            <TerminalSquare className="w-7 h-7 text-[#008C87]" />
            <span>Engineering Workspace</span>
          </h1>
          <p className="text-sm text-[#526477] mt-1">
            Execute multi-agent workflows to query repository structure, analyze changes, and generate verified code.
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs">
          <span className="text-[#526477] font-semibold">Retrieval Mode:</span>
          <select
            value={retrievalMode}
            onChange={(e: any) => setRetrievalMode(e.target.value)}
            className="bg-white border border-[#E0E6ED] text-[#102033] rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-[#008C87] shadow-xs"
          >
            <option value="hybrid">Hybrid (Vector + Knowledge Graph)</option>
            <option value="vector">Vector Only (FAISS Embeddings)</option>
            <option value="graph">Graph Only (Dependency Graph)</option>
          </select>
        </div>
      </div>

      {/* Natural Language Prompt Input Bar */}
      <div className="repomind-card p-5">
        <form onSubmit={handleRunTask} className="space-y-3">
          <div className="relative">
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. How is the repository ingestion pipeline structured, and what handles Tree-sitter AST extraction? Or: Fix the bare except clause in the reviewer agent..."
              className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl p-3.5 text-xs text-[#102033] focus:outline-none focus:border-[#008C87] font-mono resize-none leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center space-x-2 text-xs text-[#526477]">
              <Sparkles className="w-4 h-4 text-[#008C87]" />
              <span>Orchestrates 6 specialized analysis agents in isolated sequence</span>
            </div>

            <div className="flex items-center space-x-3">
              <button
                type="submit"
                disabled={executing || !prompt.trim()}
                className="btn-teal flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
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
        <div className="repomind-card p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2">
              <Cpu className="w-4 h-4 text-[#008C87]" />
              <span>Multi-Agent Fleet Pipeline</span>
            </h3>
            <span className="text-xs font-semibold text-[#526477]">
              {steps.filter(s => s.status === 'success').length}/{steps.length || 6} Done
            </span>
          </div>

          <div className="space-y-3">
            {(steps.length > 0 ? steps : initialPhases.map(p => ({ ...p, status: 'pending' as const }))).map((s, idx) => (
              <div
                key={s.id}
                className={`p-3 rounded-xl border transition-all text-xs ${
                  s.status === 'running'
                    ? 'bg-[#E6F5F3] border-[#008C87] text-[#008C87]'
                    : s.status === 'success'
                    ? 'bg-[#F5F7FA] border-[#E0E6ED] text-[#102033]'
                    : s.status === 'failed'
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-white border-[#E0E6ED] text-[#8491A3]'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center space-x-2 font-semibold">
                    <span className="w-4 h-4 rounded-full bg-[#E0E6ED] flex items-center justify-center text-[10px] text-[#102033] font-mono">
                      {idx + 1}
                    </span>
                    <span className="text-[#102033]">{s.phase}</span>
                  </div>
                  <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full font-semibold ${
                    s.status === 'running' ? 'bg-amber-100 text-amber-800 animate-pulse' :
                    s.status === 'success' ? 'bg-[#DCFCE7] text-[#15803D]' :
                    s.status === 'failed' ? 'bg-rose-50 text-rose-700' : 'bg-[#F5F7FA] text-[#8491A3]'
                  }`}>
                    {s.status}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-[#008C87]">{s.agent}</div>
                <p className="text-[11px] text-[#526477] mt-1">{s.summary}</p>
                <PytestResults cases={s.cases} output={s.pytestOutput} />
              </div>
            ))}
          </div>
        </div>

        {/* Right 2 Columns: Output, Evidence & Proposed Changes */}
        <div className="lg:col-span-2 repomind-card overflow-hidden flex flex-col">
          {/* Sub tabs */}
          <div className="p-3 bg-[#FAFCFE] border-b border-[#E0E6ED] flex items-center space-x-2 text-xs font-semibold">
            <button
              onClick={() => setActiveTab('agent_trace')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${
                activeTab === 'agent_trace'
                  ? 'btn-teal'
                  : 'text-[#526477] hover:text-[#102033]'
              }`}
            >
              Synthesis &amp; Agent Findings
            </button>
            <button
              onClick={() => setActiveTab('evidence')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${
                activeTab === 'evidence'
                  ? 'btn-teal'
                  : 'text-[#526477] hover:text-[#102033]'
              }`}
            >
              Retrieved Evidence ({analysisResult?.evidence.length ?? 0})
            </button>
            <button
              onClick={() => setActiveTab('diff')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer ${
                activeTab === 'diff'
                  ? 'btn-teal'
                  : 'text-[#526477] hover:text-[#102033]'
              }`}
            >
              Proposed Changes &amp; Approval
            </button>
          </div>

          <div className="p-6 flex-1 overflow-y-auto">
            {/* Tab 1: Synthesis & Findings */}
            {activeTab === 'agent_trace' && (
              <div className="space-y-4">
                {executing ? (
                  <div className="py-20 text-center flex flex-col items-center justify-center space-y-3">
                    <RefreshCw className="w-8 h-8 text-[#008C87] animate-spin" />
                    <div className="text-[#102033] font-bold text-sm">Agents collaborating on task...</div>
                    <p className="text-xs text-[#526477]">Querying FAISS vector index and AST knowledge graph</p>
                  </div>
                ) : !analysisResult ? (
                  <div className="py-20 text-center text-[#8491A3] text-sm">
                    Enter a task prompt or question above to start the autonomous agent pipeline.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Synthesis Card */}
                    <div className="p-5 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#15803D] flex items-center space-x-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Grounded Multi-Agent Synthesis</span>
                        </span>
                        <span className="font-mono text-[#8491A3] text-xs">
                          Model: {analysisResult.model_used || 'hybrid-retriever'}
                        </span>
                      </div>
                      <div className="text-sm text-[#102033] leading-relaxed font-normal">
                        {analysisResult.answer}
                      </div>
                      {analysisResult.degraded && (
                        <div className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                          <strong>Degraded Notice:</strong> {analysisResult.degradation_reason}
                        </div>
                      )}
                    </div>

                    {/* Agent Key Findings */}
                    <div>
                      <h4 className="text-xs font-semibold text-[#526477] uppercase tracking-wider mb-2">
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
                            className="p-3 bg-white border border-[#E0E6ED] rounded-xl hover:border-[#008C87] cursor-pointer transition text-xs space-y-1 shadow-xs"
                          >
                            <div className="font-mono text-[#102033] font-semibold truncate">
                              {ev.file_path}
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-[#526477]">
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
                  <div className="py-12 text-center text-[#8491A3] text-xs">No evidence items available.</div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {analysisResult.evidence.map((ev, idx) => (
                        <button
                          key={idx}
                          onClick={() => setSelectedEvidence(ev)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-mono transition border cursor-pointer ${
                            selectedEvidence === ev
                              ? 'bg-[#E6F5F3] border-[#008C87] text-[#008C87] font-semibold'
                              : 'bg-white border-[#E0E6ED] text-[#526477]'
                          }`}
                        >
                          {ev.file_path.split('/').pop()} {ev.symbol ? `(${ev.symbol})` : ''}
                        </button>
                      ))}
                    </div>

                    {selectedEvidence && (
                      <div className="bg-[#0C2233] border border-[#0C2233] rounded-xl p-4 space-y-2 font-mono text-xs">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-700 text-slate-400">
                          <span>{selectedEvidence.file_path}</span>
                          <span className="text-[#008C87]">Relevance: {selectedEvidence.relevance_score == null ? 'Unavailable' : (selectedEvidence.relevance_score * 100).toFixed(0) + '%'}</span>
                        </div>
                        <pre className="text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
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
                <div className="flex items-center justify-between p-3.5 bg-[#F5F7FA] rounded-xl border border-[#E0E6ED]">
                  <div className="flex items-center space-x-2">
                    <GitPullRequest className="w-4 h-4 text-[#008C87]" />
                    <span className="text-xs font-bold text-[#102033]">Synthesized Proposed Patch</span>
                  </div>

                  <div className="flex items-center space-x-2">
                    {approvalStatus === 'pending' ? (
                      <>
                        <button
                          disabled={deciding}
                          onClick={() => void decide('approve')}
                          className="flex items-center space-x-1 px-3 py-1 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg transition cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve Changes</span>
                        </button>
                        <button
                          disabled={deciding}
                          onClick={() => void decide('reject')}
                          className="flex items-center space-x-1 px-3 py-1 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </>
                    ) : (
                      <span className={`px-2.5 py-0.5 rounded text-xs font-bold uppercase font-mono ${
                        approvalStatus === 'approved' ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-rose-50 text-rose-700'
                      }`}>
                        {approvalStatus}
                      </span>
                    )}
                  </div>
                </div>

                {/* Diff Viewer */}
                {proposedDiff ? (
                  <div className="bg-[#0C2233] border border-[#0C2233] rounded-xl p-4 font-mono text-xs overflow-x-auto leading-relaxed">
                    <pre className="text-emerald-300 whitespace-pre-wrap">{proposedDiff}</pre>
                  </div>
                ) : (
                  <div className="bg-[#F5F7FA] border border-dashed border-[#CBD5E1] rounded-xl p-8 text-center text-xs text-[#526477] space-y-2">
                    <div className="font-bold text-[#102033]">No modification patch proposed</div>
                    <p className="max-w-md mx-auto text-[#526477]">
                      The agents executed an architectural investigation and grounded explanation. 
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

export default Workspace;
