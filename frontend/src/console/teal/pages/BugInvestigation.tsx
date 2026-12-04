import React, { useState } from 'react';
import {
  Bug,
  Play,
  Search,
  RefreshCw,
  FileCheck,
  Filter,
  ShieldAlert
} from 'lucide-react';
import { api } from '../services/api';
import { BugAnalysisResponse } from '../types';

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

export const BugInvestigation: React.FC<{ selectedRepoId?: string }> = () => {
  const [codeSnippet, setCodeSnippet] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [functionContext, setFunctionContext] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BugAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');

  const handleInvestigate = async () => {
    if (!codeSnippet.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.intelligence.bugAnalysis({
        code_snippet: codeSnippet,
        function_context: functionContext || undefined,
        error_message: errorMessage || undefined,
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
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'high':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'medium':
        return 'bg-[#E6F5F3] text-[#008C87] border-[#008C87]/20';
      default:
        return 'bg-[#F5F7FA] text-[#526477] border-[#E0E6ED]';
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#008C87] mb-1">
            <span className="w-2 h-2 rounded-full bg-[#008C87]" />
            <span>DIAGNOSTIC ENGINE // ROOT CAUSE</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#102033] flex items-center space-x-2.5">
            <Bug className="w-7 h-7 text-[#008C87]" />
            <span>Bug Investigation &amp; Root-Cause Diagnosis</span>
          </h1>
          <p className="text-sm text-[#526477] mt-1">
            Analyze code snippets and exception tracebacks to uncover root-cause candidates with strict Hypothesis vs Confirmed telemetry.
          </p>
        </div>

        <button
          onClick={() => {
            setCodeSnippet(SAMPLE_BUG_CODE);
            setErrorMessage(SAMPLE_ERROR_TRACE);
            setFunctionContext('parse_user_payload');
          }}
          className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold cursor-pointer"
        >
          Load KeyError Example
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Input Column */}
        <div className="repomind-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <span className="text-xs font-bold text-[#102033] uppercase tracking-wider">
              Investigation Parameters
            </span>
            <span className="text-xs text-[#526477] font-mono">AST Analysis &amp; Rule Engine</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#526477] mb-1.5 uppercase">
              Target Function Context
            </label>
            <input
              type="text"
              value={functionContext}
              onChange={(e) => setFunctionContext(e.target.value)}
              placeholder="e.g. parse_user_payload"
              className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl px-3.5 py-2 text-xs text-[#102033] font-mono focus:outline-none focus:border-[#008C87]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#526477] mb-1.5 uppercase">
              Code Snippet Under Investigation
            </label>
            <textarea
              rows={8}
              value={codeSnippet}
              onChange={(e) => setCodeSnippet(e.target.value)}
              placeholder="Paste code snippet..."
              className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl p-3 font-mono text-xs text-[#102033] focus:outline-none focus:border-[#008C87] leading-relaxed resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#526477] mb-1.5 uppercase">
              Optional Error Message / Traceback
            </label>
            <textarea
              rows={4}
              value={errorMessage}
              onChange={(e) => setErrorMessage(e.target.value)}
              placeholder="Paste terminal exception or error output..."
              className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl p-3 font-mono text-xs text-rose-700 focus:outline-none focus:border-rose-400 leading-relaxed resize-none"
            />
          </div>

          <button
            onClick={handleInvestigate}
            disabled={loading || !codeSnippet.trim()}
            className="btn-teal w-full flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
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
        <div className="repomind-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2">
              <ShieldAlert className="w-4 h-4 text-[#008C87]" />
              <span>Candidate Root Causes &amp; Hypotheses</span>
            </h3>
            <div className="flex items-center space-x-2">
              {result && (
                <div className="flex items-center space-x-1.5 text-xs">
                  <Filter className="w-3.5 h-3.5 text-[#526477]" />
                  <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    className="bg-[#F5F7FA] border border-[#E0E6ED] text-[#102033] rounded-xl px-2.5 py-1 text-xs focus:outline-none"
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
                <span className="text-[11px] font-mono text-[#526477]">
                  {result.candidates.filter(c => severityFilter === 'ALL' || c.severity.toLowerCase() === severityFilter.toLowerCase()).length} of {result.candidates.length} findings
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs">
              {error}
            </div>
          )}

          {!result ? (
            <div className="py-24 text-center text-[#8491A3] text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6F5F3] text-[#008C87] flex items-center justify-center">
                <Search className="w-6 h-6" />
              </div>
              <p className="max-w-xs text-[#526477]">
                Run investigation to isolate root causes and hypothesis verification steps.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-xs overflow-y-auto max-h-[580px]">
              {result.candidates.filter(c => severityFilter === 'ALL' || c.severity.toLowerCase() === severityFilter.toLowerCase()).length === 0 ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800">
                  No {severityFilter !== 'ALL' ? severityFilter : ''} candidate root causes found for this filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {result.candidates
                    .filter(c => severityFilter === 'ALL' || c.severity.toLowerCase() === severityFilter.toLowerCase())
                    .map((cand, idx) => (
                    <div
                      key={idx}
                      className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2.5 hover:border-[#008C87] transition"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${getSeverityBadge(cand.severity)}`}>
                            {cand.severity}
                          </span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase font-semibold ${
                            cand.is_hypothesis
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}>
                            {cand.is_hypothesis ? 'Hypothesis' : 'Confirmed Finding'}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[#526477]">
                          Confidence: {(cand.confidence * 100).toFixed(0)}%
                        </span>
                      </div>

                      <div className="font-semibold text-[#102033] text-xs leading-relaxed">
                        {cand.description}
                      </div>

                      <div className="text-[11px] font-mono text-[#526477] bg-white px-3 py-1.5 rounded-xl border border-[#E0E6ED]">
                        Location: {cand.location || 'code_snippet'}
                      </div>

                      {cand.evidence && cand.evidence.length > 0 && (
                        <div className="space-y-1 pt-1">
                          <span className="text-[10px] text-[#526477] uppercase tracking-wider font-semibold">Supporting Signals</span>
                          {cand.evidence.map((ev, i) => (
                            <div key={i} className="text-[11px] text-[#526477] flex items-center space-x-1.5">
                              <span className="text-[#008C87]">&bull;</span>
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
              {result.recommended_verification && result.recommended_verification.length > 0 && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-2">
                  <span className="text-xs font-bold text-emerald-900 flex items-center space-x-1.5">
                    <FileCheck className="w-4 h-4 text-emerald-600" />
                    <span>Recommended Verification Actions</span>
                  </span>
                  <div className="space-y-1.5">
                    {result.recommended_verification.map((v, i) => (
                      <div key={i} className="text-xs text-emerald-800 flex items-center space-x-2">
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
