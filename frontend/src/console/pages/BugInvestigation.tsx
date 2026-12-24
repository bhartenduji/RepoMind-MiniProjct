import { RepositorySource } from '../components/RepositorySource';
import { CloudAssistanceOption, CloudAssistanceResult } from '../components/CloudAssistance';
import React, { useState } from 'react';
import {
  Bug,
  Play,
  AlertTriangle,
  CheckCircle,
  HelpCircle,
  ShieldAlert,
  Search,
  Code2,
  Cpu,
  RefreshCw,
  Terminal,
  FileCheck,
  Filter
} from 'lucide-react';
import { api } from '../services/api';
import { BugAnalysisResponse, BugCandidate } from '../types';
import { AnalysisProvenanceCard } from '../components/AnalysisProvenanceCard';

const SAMPLE_BUG_CODE = `def parse_user_payload(raw_data: str) -> dict:
    # Potential unhandled NoneType and JSONDecodeError
    try:
        import json
        payload = json.loads(raw_data)
        token = payload["auth"]["token"]
        return {"user": payload["user_id"], "token": token}
    except:
        return {}
`;

const SAMPLE_ERROR_TRACE = `Traceback (most recent call last):
  File "app/service.py", line 42, in handle_request
    token = payload["auth"]["token"]
KeyError: 'auth'
`;

export const BugInvestigation: React.FC<{ selectedRepoId?: string }> = ({ selectedRepoId }) => {
  const [codeSnippet, setCodeSnippet] = useState('');
  const [useCloud, setUseCloud] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [functionContext, setFunctionContext] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BugAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');

  const handleInvestigate = async () => {
    if (!codeSnippet.trim()) return;
    setLoading(true);
    setUseCloud(false);
    setError(null);
    try {
      const res = await api.intelligence.bugAnalysis({
        code_snippet: codeSnippet,
        function_context: functionContext || undefined,
        error_message: errorMessage || undefined,
        use_llm: useCloud,
      });
      setResult(res);
    } catch (err: any) {
      setError(err.message || 'Bug investigation failed');
    } finally {
      setLoading(false);
    }
  };

  const getSeverityBadge = (sev: string) => {
    switch (sev.toLowerCase()) {
      case 'critical':
        return 'bg-rose-50 text-rose-700 dark:bg-workspace-surface dark:text-workspace-error border-rose-200 dark:border-workspace-line';
      case 'high':
        return 'bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border-amber-200 dark:border-workspace-line';
      case 'medium':
        return 'bg-slate-100 text-slate-700 dark:bg-workspace-raised dark:text-workspace-secondary border-slate-200 dark:border-workspace-line';
      default:
        return 'bg-slate-50 text-slate-600 dark:bg-workspace-raised dark:text-workspace-secondary border-slate-200 dark:border-workspace-line';
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <RepositorySource key={selectedRepoId || "none"} repositoryId={selectedRepoId} kind="source" onLoad={data => { setCodeSnippet(data.content); setFunctionContext(''); setErrorMessage(''); setResult(null); }} />
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-workspace-line">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
            <Bug className="w-6 h-6 text-slate-800 dark:text-workspace-ink" />
            <span>Bug Investigation & Root-Cause Diagnosis</span>
          </h1>
          <p className="text-sm rm-muted dark:text-workspace-secondary mt-1">
            Analyze code snippets and exception tracebacks to uncover root-cause candidates with strict Hypothesis vs Confirmed telemetry.
          </p>
        </div>

        <button
          onClick={() => {
            setCodeSnippet(SAMPLE_BUG_CODE);
            setErrorMessage(SAMPLE_ERROR_TRACE);
            setFunctionContext('parse_user_payload');
          }}
          className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold"
        >
          Load KeyError Example
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Input Column */}
        <div className="vercel-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <span className="text-xs font-semibold text-slate-800 dark:text-workspace-ink uppercase tracking-wider">
              Investigation Parameters
            </span>
            <span className="text-xs rm-muted font-mono">AST Analysis & Rule Engine</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-workspace-secondary mb-1.5">
              Target Function Context
            </label>
            <input
              type="text"
              value={functionContext}
              onChange={(e) => setFunctionContext(e.target.value)}
              placeholder="e.g. parse_user_payload"
              className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-workspace-ink font-mono focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-workspace-secondary mb-1.5">
              Code Snippet Under Investigation
            </label>
            <textarea
              rows={8}
              value={codeSnippet}
              onChange={(e) => setCodeSnippet(e.target.value)}
              placeholder="Paste code snippet..."
              className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl p-3 font-mono text-xs text-slate-900 dark:text-workspace-ink focus:outline-none focus:ring-2 focus:ring-slate-400 leading-relaxed resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-workspace-secondary mb-1.5">
              Optional Error Message / Traceback
            </label>
            <textarea
              rows={4}
              value={errorMessage}
              onChange={(e) => setErrorMessage(e.target.value)}
              placeholder="Paste terminal exception or error output..."
              className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl p-3 font-mono text-xs text-rose-700 dark:text-workspace-error focus:outline-none focus:ring-2 focus:ring-slate-400 leading-relaxed resize-none"
            />
          </div>

          <CloudAssistanceOption checked={useCloud} onChange={setUseCloud} disabled={loading}
            shared="Shares a source excerpt, traceback, and local findings with the configured provider." />
          <button
            onClick={handleInvestigate}
            disabled={loading || !codeSnippet.trim()}
            className="btn-primary w-full"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Diagnosing Root Causes...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Investigate Root Causes</span>
              </>
            )}
          </button>
        </div>

        {/* Results Column */}
        <div className="vercel-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
              <ShieldAlert className="w-4 h-4 text-slate-700 dark:text-workspace-secondary" />
              <span>Candidate Root Causes & Hypotheses</span>
            </h3>
            <div className="flex items-center space-x-2">
              {result && (
                <div className="flex items-center space-x-1.5 text-xs">
                  <Filter className="w-3.5 h-3.5 rm-muted" />
                  <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    className="bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line text-slate-800 dark:text-workspace-ink rounded-xl px-2.5 py-1 text-xs focus:outline-none"
                  >
                    <option value="ALL">All Severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              )}
              {result && (
                <span className="text-[11px] font-mono rm-muted">
                  {result.candidates.filter(c => severityFilter === 'ALL' || c.severity.toLowerCase() === severityFilter.toLowerCase()).length} of {result.candidates.length} findings
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3.5 bg-rose-50 dark:bg-workspace-surface border border-rose-200 dark:border-workspace-line rounded-xl text-rose-700 dark:text-workspace-error text-xs">
              {error}
            </div>
          )}

          {!result ? (
            <div className="py-24 text-center rm-muted text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-workspace-raised flex items-center justify-center rm-muted">
                <Search className="w-6 h-6 rm-muted" />
              </div>
              <p className="max-w-xs rm-muted">
                Run investigation to isolate root causes and hypothesis verification steps.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-xs overflow-y-auto max-h-[580px]">
              <AnalysisProvenanceCard provenance={result.provenance} />
              {result.candidates.filter(c => severityFilter === 'ALL' || c.severity.toLowerCase() === severityFilter.toLowerCase()).length === 0 ? (
                <div className="p-4 bg-emerald-50 dark:bg-workspace-surface border border-emerald-200 dark:border-workspace-line rounded-xl text-emerald-700 dark:text-workspace-success">
                  No {severityFilter !== 'ALL' ? severityFilter : ''} candidate root causes found for this filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {result.candidates
                    .filter(c => severityFilter === 'ALL' || c.severity.toLowerCase() === severityFilter.toLowerCase())
                    .map((cand, idx) => (
                    <div
                      key={idx}
                      className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2.5 hover:border-slate-300 transition"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${getSeverityBadge(cand.severity)}`}>
                            {cand.severity}
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase font-semibold ${
                            cand.is_hypothesis
                              ? 'bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border border-amber-200 dark:border-workspace-line'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-workspace-surface dark:text-workspace-success border border-emerald-200 dark:border-workspace-line'
                          }`}>
                            {cand.is_hypothesis ? 'Hypothesis' : 'Confirmed Finding'}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] rm-muted">
                          Confidence: {(cand.confidence * 100).toFixed(0)}%
                        </span>
                      </div>

                      <div className="font-semibold text-slate-900 dark:text-workspace-ink text-xs leading-relaxed">
                        {cand.description}
                      </div>

                      <div className="text-[11px] font-mono text-slate-700 dark:text-workspace-secondary bg-white dark:bg-workspace-surface px-3 py-1.5 rounded-xl border border-slate-200 dark:border-workspace-line">
                        Location: {cand.location || 'code_snippet'}
                      </div>

                      {cand.evidence && cand.evidence.length > 0 && (
                        <div className="space-y-1 pt-1">
                          <span className="text-[10px] rm-muted uppercase tracking-wider font-semibold">Supporting Signals</span>
                          {cand.evidence.map((ev, i) => (
                            <div key={i} className="text-[11px] text-slate-600 dark:text-workspace-secondary flex items-center space-x-1.5">
                              <span className="rm-muted">&bull;</span>
                              <span>{ev}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Recommended Verification Steps */}
              <CloudAssistanceResult explanation={result.llm_explanation} title="Cloud bug hypotheses" />
              {result.recommended_verification && result.recommended_verification.length > 0 && (
                <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-1.5">
                    <FileCheck className="w-4 h-4 text-emerald-600 dark:text-workspace-success" />
                    <span>Recommended Verification Actions</span>
                  </span>
                  <div className="space-y-1.5">
                    {result.recommended_verification.map((v, i) => (
                      <div key={i} className="text-xs text-slate-600 dark:text-workspace-secondary flex items-center space-x-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                        <span>{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BugInvestigation;
