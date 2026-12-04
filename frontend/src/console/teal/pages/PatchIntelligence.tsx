import React, { useState, useEffect } from 'react';
import {
  FileDiff,
  Play,
  CheckCircle2,
  AlertCircle,
  FileCode,
  Check,
  X,
  Sliders,
  Info
} from 'lucide-react';
import { api } from '../services/api';
import { PatchAnalysisResponse } from '../types';

const SAMPLE_DIFF_BUG_FIX = `--- a/backend/app/knowledge/retriever.py
+++ b/backend/app/knowledge/retriever.py
@@ -45,7 +45,8 @@ class KnowledgeRetriever:
         if not query:
             return []
-        results = self.vector_store.search(query, k=top_k)
+        cleaned_query = query.strip().lower()
+        results = self.vector_store.search(cleaned_query, k=top_k)
         return results
 `;

const SAMPLE_DIFF_FEATURE = `--- a/backend/app/api/v1/metrics.py
+++ b/backend/app/api/v1/metrics.py
@@ -0,0 +1,15 @@
+from fastapi import APIRouter
+import psutil
+
+router = APIRouter(prefix="/metrics")
+
+@router.get("")
+async def get_metrics():
+    """Collect real-time system performance counters."""
+    return {
+        "cpu_usage": psutil.cpu_percent(),
+        "memory_percent": psutil.virtual_memory().percent
+    }
+`;

export const PatchIntelligence: React.FC<{ selectedRepoId?: string }> = () => {
  const [diffText, setDiffText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PatchAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async () => {
    if (!diffText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.intelligence.patch(diffText);
      setResult(res);
    } catch (err: any) {
      setError(err.message || 'Patch analysis request failed');
    } finally {
      setLoading(false);
    }
  };

  // Keyboard shortcut: Ctrl+Enter / Cmd+Enter to analyze
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleAnalyze();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [diffText]);

  // Derived graph metrics
  const linesAdded = result?.features.lines_added ?? 0;
  const linesDeleted = result?.features.lines_deleted ?? 0;
  const totalChurn = linesAdded + linesDeleted;
  const addRatio = totalChurn > 0 ? (linesAdded / totalChurn) * 100 : null;
  const delRatio = totalChurn > 0 ? (linesDeleted / totalChurn) * 100 : null;

  const isBugFix = result?.prediction === 'bug_fix';
  const confidence = result?.confidence ?? null;
  const bugProbability = confidence == null ? null : isBugFix ? confidence : 1 - confidence;
  const featureProbability = bugProbability == null ? null : 1 - bugProbability;

  const entropy = result?.features.change_entropy ?? 0;
  const entropyLevel = entropy < 0.2 ? 'Low Churn' : entropy < 0.6 ? 'Moderate Churn' : 'High Churn';

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#008C87] mb-1">
            <span className="w-2 h-2 rounded-full bg-[#008C87]" />
            <span>PATCH CLASSIFIER // INTENT DIAGNOSTICS</span>
          </div>
          <div className="flex items-center space-x-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#102033] flex items-center space-x-2">
              <FileDiff className="w-7 h-7 text-[#008C87]" />
              <span>Patch Analysis & Intent Classification</span>
            </h1>
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#E6F5F3] text-[#008C87] border border-[#008C87]/20 font-bold">
              {result ? (result.is_heuristic ? 'AST Rule Baseline' : 'Trained Neural Model') : 'No result yet'}
            </span>
          </div>
          <p className="text-sm text-[#526477] mt-1">
            Evaluates commit changes, verifies bug-fix versus feature patterns, and reviews structural code churn.
          </p>
        </div>

        {/* Quick Sample Selector */}
        <div className="flex items-center space-x-2">
          <span className="text-xs text-[#526477] mr-1 hidden sm:inline font-semibold">Load Sample:</span>
          <button
            onClick={() => {
              setDiffText(SAMPLE_DIFF_BUG_FIX);
              setResult(null);
            }}
            className="btn-secondary !py-1.5 !px-3 text-xs font-semibold cursor-pointer"
          >
            Bug Fix
          </button>
          <button
            onClick={() => {
              setDiffText(SAMPLE_DIFF_FEATURE);
              setResult(null);
            }}
            className="btn-secondary !py-1.5 !px-3 text-xs font-semibold cursor-pointer"
          >
            Feature Addition
          </button>
          <button
            onClick={() => {
              setDiffText('');
              setResult(null);
            }}
            className="px-3 py-1.5 text-xs text-[#526477] hover:text-[#102033] rounded-xl hover:bg-[#F5F7FA] font-medium transition cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="repomind-card px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center space-x-2 text-[#102033]"><Sliders className="w-4 h-4 text-[#008C87]" /><span className="font-bold">Classifier benchmark metrics</span></div>
        <span className="font-mono text-[#526477]">Unavailable: the analysis API does not publish benchmark results.</span>
      </div>

      {/* Main Grid: Code Input & Visual Intelligence Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Code Editor (5 cols) */}
        <div className="lg:col-span-5 repomind-card overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#E0E6ED] flex items-center justify-between text-xs bg-[#FAFCFE]">
            <span className="font-bold text-[#102033]">Unified Git Diff</span>
            <span className="text-[11px] font-mono text-[#526477]">
              {diffText ? `${diffText.split('\n').length} lines` : '0 lines'}
            </span>
          </div>

          <div className="p-4 flex-1 flex flex-col space-y-3">
            <textarea
              rows={18}
              value={diffText}
              onChange={(e) => setDiffText(e.target.value)}
              placeholder="Paste unified git diff here (e.g. output from 'git diff' or PR review)..."
              className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl p-3 font-mono text-xs text-[#102033] focus:outline-none focus:border-[#008C87] resize-none leading-relaxed flex-1"
              spellCheck={false}
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#526477] hidden sm:inline">
                Press <kbd className="px-1.5 py-0.5 rounded-md bg-[#F5F7FA] text-[#102033] border border-[#E0E6ED] font-mono text-[10px]">Ctrl+Enter</kbd> to analyze
              </span>
              <button
                onClick={handleAnalyze}
                disabled={loading || !diffText.trim()}
                className="btn-teal w-full sm:w-auto px-4 py-2 text-xs font-semibold rounded-xl flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Analyze Patch</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Visual Findings & Graphs (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {error && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!result ? (
            <div className="p-12 repomind-card text-center flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6F5F3] text-[#008C87] flex items-center justify-center">
                <FileDiff className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#102033]">No Analysis Results Yet</h3>
                <p className="text-xs text-[#526477] mt-1 max-w-sm leading-relaxed">
                  Paste a git diff on the left and click &quot;Analyze Patch&quot; to review classification intent, churn distribution, and safety signals.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Verdict Card */}
              <div className="repomind-card p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-mono text-[#526477] uppercase tracking-wider block font-bold">
                      Classification Result
                    </span>
                    <div className="text-lg font-bold text-[#102033] mt-1 flex items-center space-x-2.5">
                      <span className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold font-mono uppercase tracking-wide border ${
                        isBugFix
                          ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                          : 'bg-[#E6F5F3] text-[#008C87] border-[#008C87]/20'
                      }`}>
                        {isBugFix ? <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" /> : <FileCode className="w-3.5 h-3.5 text-[#008C87]" />}
                        <span>{result.prediction.replace('_', ' ')}</span>
                      </span>
                      <span className="text-xs font-mono text-[#526477]">
                        ({confidence == null ? 'confidence unavailable' : Math.round(confidence * 100) + '% confidence'})
                      </span>
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <span className="text-[11px] font-mono text-[#526477] uppercase tracking-wider block font-bold">
                      Inference Engine
                    </span>
                    <span className="text-xs font-semibold text-[#102033] mt-1 block font-mono">
                      {result.method === 'hybrid_neural_classifier' ? 'Trained Transformer + MLP' : 'Structural Heuristics'}
                    </span>
                  </div>
                </div>

                {/* Intent Probability Distribution Bar */}
                <div className="pt-2 border-t border-[#E0E6ED] space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-[#526477]">Intent Distribution</span>
                    <span className="font-mono text-[#102033] font-semibold">
                      {bugProbability == null || featureProbability == null ? 'Distribution unavailable' : 'Bug Fix ' + Math.round(bugProbability * 100) + '% • Feature ' + Math.round(featureProbability * 100) + '%'}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-[#F5F7FA] rounded-full overflow-hidden flex border border-[#E0E6ED]">
                    <div
                      style={{ width: bugProbability == null ? '0%' : Math.round(bugProbability * 100) + '%' }}
                      className="bg-[#15803D] h-full transition-all duration-300"
                      title={bugProbability == null ? 'Unavailable' : 'Bug Fix: ' + (bugProbability * 100).toFixed(1) + '%'}
                    />
                    <div
                      style={{ width: featureProbability == null ? '0%' : Math.round(featureProbability * 100) + '%' }}
                      className="bg-[#008C87] h-full transition-all duration-300"
                      title={featureProbability == null ? 'Unavailable' : 'Feature / Other: ' + (featureProbability * 100).toFixed(1) + '%'}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#526477] font-mono">
                    <span className="flex items-center space-x-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#15803D] inline-block" />
                      <span>Bug Fix Pattern</span>
                    </span>
                    <span className="flex items-center space-x-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#008C87] inline-block" />
                      <span>Feature / Refactor Pattern</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Code Churn & Diff Composition */}
              <div className="repomind-card p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#526477]">
                    Code Churn Composition
                  </h3>
                  <span className="text-xs font-mono text-[#526477]">
                    Total {totalChurn} lines ({linesAdded >= linesDeleted ? `+${linesAdded - linesDeleted}` : `${linesAdded - linesDeleted}`} net)
                  </span>
                </div>

                {/* Stacked Proportional Bar */}
                <div className="h-3 w-full bg-[#F5F7FA] rounded-full overflow-hidden flex border border-[#E0E6ED]">
                  <div
                    style={{ width: addRatio == null ? '0%' : addRatio + '%' }}
                    className="bg-[#15803D] h-full transition-all duration-300"
                    title={`+${linesAdded} additions`}
                  />
                  <div
                    style={{ width: delRatio == null ? '0%' : delRatio + '%' }}
                    className="bg-rose-500 h-full transition-all duration-300"
                    title={`-${linesDeleted} deletions`}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5 pt-1 text-center font-mono">
                  <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED]">
                    <span className="text-[10px] text-[#526477] block uppercase font-sans font-bold">Additions</span>
                    <span className="text-base font-bold text-[#15803D] mt-0.5 block">+{linesAdded}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED]">
                    <span className="text-[10px] text-[#526477] block uppercase font-sans font-bold">Deletions</span>
                    <span className="text-base font-bold text-rose-600 mt-0.5 block">-{linesDeleted}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED]">
                    <span className="text-[10px] text-[#526477] block uppercase font-sans font-bold">Net Delta</span>
                    <span className="text-base font-bold text-[#102033] mt-0.5 block">
                      {linesAdded - linesDeleted > 0 ? `+${linesAdded - linesDeleted}` : linesAdded - linesDeleted}
                    </span>
                  </div>
                </div>
              </div>

              {/* Structural Metrics & Signals Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="repomind-card p-4">
                  <span className="text-[11px] text-[#526477] font-semibold uppercase block">Files Touched</span>
                  <div className="text-xl font-bold font-mono text-[#102033] mt-1">
                    {result.features.files_changed ?? 1}
                  </div>
                  <span className="text-[10px] text-[#526477] font-mono truncate block mt-0.5">
                    {result.features.languages_affected?.join(', ') || 'Code'}
                  </span>
                </div>

                <div className="repomind-card p-4">
                  <span className="text-[11px] text-[#526477] font-semibold uppercase block">Diff Hunks</span>
                  <div className="text-xl font-bold font-mono text-[#102033] mt-1">
                    {result.features.hunks_count ?? 1}
                  </div>
                  <span className="text-[10px] text-[#8491A3] block mt-0.5">Change regions</span>
                </div>

                <div className="repomind-card p-4">
                  <span className="text-[11px] text-[#526477] font-semibold uppercase block">Change Entropy</span>
                  <div className="text-xl font-bold font-mono text-[#008C87] mt-1">
                    {typeof entropy === 'number' ? entropy.toFixed(2) : '0.00'}
                  </div>
                  <span className="text-[10px] text-[#8491A3] block mt-0.5">{entropyLevel}</span>
                </div>

                <div className="repomind-card p-4">
                  <span className="text-[11px] text-[#526477] font-semibold uppercase block">Max File Size</span>
                  <div className="text-xl font-bold font-mono text-[#102033] mt-1">
                    {result.features.max_file_changes ?? totalChurn}
                  </div>
                  <span className="text-[10px] text-[#8491A3] block mt-0.5">Peak churn file</span>
                </div>
              </div>

              {/* Safety & Completeness Checklist */}
              <div className="repomind-card p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#526477]">
                  Engineering Safety Checklist
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED] flex items-center space-x-2">
                    {result.features.has_test_changes ? (
                      <Check className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                    ) : (
                      <X className="w-3.5 h-3.5 text-[#8491A3] shrink-0" />
                    )}
                    <span className={result.features.has_test_changes ? 'text-[#102033] font-bold' : 'text-[#8491A3]'}>
                      Tests Included
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED] flex items-center space-x-2">
                    {result.features.has_doc_changes ? (
                      <Check className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                    ) : (
                      <X className="w-3.5 h-3.5 text-[#8491A3] shrink-0" />
                    )}
                    <span className={result.features.has_doc_changes ? 'text-[#102033] font-bold' : 'text-[#8491A3]'}>
                      Docs Updated
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED] flex items-center space-x-2">
                    {result.features.has_config_changes ? (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-[#8491A3] shrink-0" />
                    )}
                    <span className="text-[#102033] font-medium">
                      {result.features.has_config_changes ? 'Config Changed' : 'Config Intact'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED] flex items-center space-x-2">
                    {result.features.has_import_changes ? (
                      <Info className="w-3.5 h-3.5 text-[#008C87] shrink-0" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-[#8491A3] shrink-0" />
                    )}
                    <span className="text-[#102033] font-medium">
                      {result.features.has_import_changes ? 'Imports Modified' : 'Imports Intact'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Modified Files Table */}
              {result.features.file_paths && result.features.file_paths.length > 0 && (
                <div className="repomind-card p-5 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#526477]">
                    Modified File Locations ({result.features.file_paths.length})
                  </h3>
                  <div className="space-y-1.5 font-mono text-xs">
                    {(result.features.file_paths as string[]).map((p: string, idx: number) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED] text-[#102033] truncate">
                        {p}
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

export default PatchIntelligence;
