import { RepositorySource } from '../components/RepositorySource';
import React, { useState, useEffect } from 'react';
import {
  FileDiff,
  Play,
  CheckCircle2,
  AlertCircle,
  FileCode,
  ShieldCheck,
  Check,
  X,
  FileText,
  Sliders,
  ExternalLink,
  Info
} from 'lucide-react';
import { api } from '../services/api';
import { PatchAnalysisResponse } from '../types';
import { AnalysisProvenanceCard } from '../components/AnalysisProvenanceCard';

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

export const PatchIntelligence: React.FC<{ selectedRepoId?: string }> = ({ selectedRepoId }) => {
  const [diffText, setDiffText] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PatchAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pullRequestNumber, setPullRequestNumber] = useState('');
  const [importingPullRequest, setImportingPullRequest] = useState(false);
  const [importedPullRequest, setImportedPullRequest] = useState<number | null>(null);

  const handleImportPullRequest = async () => {
    const number = Number(pullRequestNumber);
    if (!selectedRepoId || !Number.isSafeInteger(number) || number < 1) {
      setError('Select a GitHub repository and enter a valid pull request number.');
      return;
    }
    setImportingPullRequest(true);
    setError(null);
    try {
      const response = await api.repositories.pullRequestDiff(selectedRepoId, number);
      setDiffText(response.diff);
      setImportedPullRequest(number);
      setResult(null);
    } catch (err: any) {
      setError(err.message || 'Could not import the pull request diff.');
    } finally {
      setImportingPullRequest(false);
    }
  };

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
  const addRatio = totalChurn > 0 ? (linesAdded / totalChurn) * 100 : 50;
  const delRatio = totalChurn > 0 ? (linesDeleted / totalChurn) * 100 : 50;

  const isBugFix = result?.prediction === 'bug_fix';
  const probabilities = result?.probabilities;
  const [nonBugProbability, bugProbability] = probabilities ?? [0, 0];

  const entropy = result?.features.change_entropy ?? 0;
  const entropyLevel = entropy < 0.2 ? 'Low Churn' : entropy < 0.6 ? 'Moderate Churn' : 'High Churn';

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <RepositorySource key={selectedRepoId || "none"} repositoryId={selectedRepoId} kind="diff" onLoad={data => { setDiffText(data.diff); setImportedPullRequest(null); setResult(null); }} />
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-workspace-line">
        <div>
          <div className="flex items-center space-x-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
              <FileDiff className="w-6 h-6 text-slate-800 dark:text-workspace-ink" />
              <span>Patch Analysis & Intent Classification</span>
            </h1>
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 dark:bg-workspace-raised dark:text-workspace-ink border border-slate-200 dark:border-workspace-line font-semibold">
              {!result ? 'Awaiting analysis' : result.is_heuristic ? 'Rule baseline' : 'Trained patch classifier'}
            </span>
          </div>
          <p className="text-sm rm-muted dark:text-workspace-secondary mt-1">
            Evaluates commit changes, verifies bug-fix versus feature patterns, and reviews structural code churn.
          </p>
        </div>

        {/* Quick Sample Selector */}
        <div className="flex items-center space-x-2">
          <span className="text-xs rm-muted mr-1 hidden sm:inline font-medium">Load Sample:</span>
          <button
            onClick={() => {
              setDiffText(SAMPLE_DIFF_BUG_FIX);
              setResult(null);
            }}
            className="px-3 py-1.5 text-xs text-slate-700 dark:text-workspace-secondary hover:text-slate-900 bg-white dark:bg-workspace-raised rounded-xl border border-slate-200 dark:border-workspace-line font-medium shadow-xs transition"
          >
            Bug Fix
          </button>
          <button
            onClick={() => {
              setDiffText(SAMPLE_DIFF_FEATURE);
              setResult(null);
            }}
            className="px-3 py-1.5 text-xs text-slate-700 dark:text-workspace-secondary hover:text-slate-900 bg-white dark:bg-workspace-raised rounded-xl border border-slate-200 dark:border-workspace-line font-medium shadow-xs transition"
          >
            Feature Addition
          </button>
          <button
            onClick={() => {
              setDiffText('');
              setResult(null);
            }}
            className="px-3 py-1.5 text-xs rm-muted hover:text-slate-800 rounded-xl hover:bg-slate-100 dark:hover:bg-workspace-raised font-medium transition"
          >
            Clear
          </button>
        </div>
      </div>

      {(result as any)?.evaluation && <div className="vercel-card p-4 text-sm space-y-2">
        <strong>Measured evaluation: {((result as any).evaluation.test.accuracy * 100).toFixed(1)}% accuracy; {((result as any).evaluation.test.f1 * 100).toFixed(1)}% F1</strong>
        <p>{(result as any).evaluation.counts.test} held-out patches; commits separated and exact patches deduplicated. Repository generalization has not been established.</p>
      </div>}

      {/* Main Grid: Code Input & Visual Intelligence Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Code Editor (5 cols) */}
        <div className="lg:col-span-5 vercel-card overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-workspace-line flex items-center justify-between text-xs bg-slate-50/50 dark:bg-workspace-raised">
            <span className="font-semibold text-slate-800 dark:text-workspace-ink">Unified Git Diff</span>
            <span className="text-[11px] font-mono rm-muted">
              {diffText ? `${diffText.split('\n').length} lines` : '0 lines'}
            </span>
          </div>

          <div className="p-4 flex-1 flex flex-col space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="patch-pr-number" className="text-xs font-semibold text-slate-700 dark:text-workspace-secondary">GitHub PR #</label>
              <input
                id="patch-pr-number"
                type="number"
                min="1"
                step="1"
                value={pullRequestNumber}
                onChange={(event) => setPullRequestNumber(event.target.value)}
                placeholder="Number"
                className="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 dark:border-workspace-line dark:bg-workspace-raised dark:text-workspace-ink"
              />
              <button type="button" onClick={handleImportPullRequest} disabled={!selectedRepoId || importingPullRequest}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-50 dark:border-workspace-line dark:text-workspace-ink">
                {importingPullRequest ? 'Importing...' : 'Import PR diff'}
              </button>
              {importedPullRequest !== null && <span className="text-xs rm-muted">Imported PR #{importedPullRequest}</span>}
            </div>
            <textarea
              rows={18}
              value={diffText}
              onChange={(e) => { setDiffText(e.target.value); setImportedPullRequest(null); }}
              placeholder="Paste unified git diff here (e.g. output from 'git diff' or PR review)..."
              className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl p-3 font-mono text-xs text-slate-900 dark:text-workspace-ink focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none leading-relaxed flex-1"
              spellCheck={false}
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs rm-muted hidden sm:inline">
                Press <kbd className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-workspace-raised text-slate-700 dark:text-workspace-secondary border border-slate-200 dark:border-workspace-line font-mono text-[10px]">Ctrl+Enter</kbd> to analyze
              </span>
              <button
                onClick={handleAnalyze}
                disabled={loading || !diffText.trim()}
                className="btn-primary w-full sm:w-auto"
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
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-workspace-surface border border-rose-200 dark:border-workspace-line text-rose-700 dark:text-workspace-error text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!result ? (
            <div className="p-12 vercel-card text-center flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-workspace-raised flex items-center justify-center rm-muted">
                <FileDiff className="w-6 h-6 text-slate-600 dark:text-workspace-secondary" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">No Analysis Results Yet</h3>
                <p className="text-xs rm-muted dark:text-workspace-secondary mt-1 max-w-sm leading-relaxed">
                  Paste a git diff on the left and click &quot;Analyze Patch&quot; to review classification intent, churn distribution, and safety signals.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Verdict Card */}
              <div className="vercel-card p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-mono rm-muted uppercase tracking-wider block font-medium">
                      Classification Result
                    </span>
                    <div className="text-lg font-bold text-slate-900 dark:text-workspace-ink mt-1 flex items-center space-x-2.5">
                      <span className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold font-mono uppercase tracking-wide border ${
                        isBugFix
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-workspace-surface dark:text-workspace-success border-emerald-200 dark:border-workspace-line'
                          : 'bg-slate-100 text-slate-800 dark:bg-workspace-raised dark:text-workspace-ink border-slate-200 dark:border-workspace-line'
                      }`}>
                        {isBugFix ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <FileCode className="w-3.5 h-3.5 text-slate-700 dark:text-workspace-secondary" />}
                        <span>{result.prediction.replace('_', ' ')}</span>
                      </span>
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <span className="text-[11px] font-mono rm-muted uppercase tracking-wider block font-medium">
                      Inference Engine
                    </span>
                    <span className="text-xs font-medium text-slate-700 dark:text-workspace-secondary mt-1 block">
                      {result.method === 'tfidf_logistic_classifier' ? 'Trained TF-IDF classifier'
                        : result.method === 'hybrid_neural_classifier' ? 'Trained Transformer + MLP' : 'Patch rules'}
                    </span>
                  </div>
                </div>

                <AnalysisProvenanceCard provenance={result.provenance} />

                {probabilities && <div className="pt-2 border-t border-slate-100 dark:border-workspace-line space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="rm-muted">Classifier probabilities</span>
                    <span className="font-mono text-slate-700 dark:text-workspace-secondary">
                      Bug Fix {Math.round(bugProbability * 100)}% &bull; Other {Math.round(nonBugProbability * 100)}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 dark:bg-workspace-raised rounded-full overflow-hidden flex border border-slate-200 dark:border-workspace-line">
                    <div
                      style={{ width: `${Math.round(bugProbability * 100)}%` }}
                      className="bg-emerald-500 h-full transition-all duration-300"
                      title={`Bug Fix: ${(bugProbability * 100).toFixed(1)}%`}
                    />
                    <div
                      style={{ width: `${Math.round(nonBugProbability * 100)}%` }}
                      className="bg-slate-700 h-full transition-all duration-300"
                      title={`Other: ${(nonBugProbability * 100).toFixed(1)}%`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] rm-muted font-mono">
                    <span className="flex items-center space-x-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                      <span>Bug Fix Pattern</span>
                    </span>
                    <span className="flex items-center space-x-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-700 inline-block" />
                      <span>Feature / Refactor Pattern</span>
                    </span>
                  </div>
                </div>}
              </div>

              {/* Code Churn & Diff Composition */}
              <div className="vercel-card p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider rm-muted">
                    Code Churn Composition
                  </h3>
                  <span className="text-xs font-mono rm-muted">
                    Total {totalChurn} lines ({linesAdded >= linesDeleted ? `+${linesAdded - linesDeleted}` : `${linesAdded - linesDeleted}`} net)
                  </span>
                </div>

                {/* Stacked Proportional Bar */}
                <div className="h-3 w-full bg-slate-100 dark:bg-workspace-raised rounded-full overflow-hidden flex border border-slate-200 dark:border-workspace-line">
                  <div
                    style={{ width: `${addRatio}%` }}
                    className="bg-emerald-500 h-full transition-all duration-300"
                    title={`+${linesAdded} additions`}
                  />
                  <div
                    style={{ width: `${delRatio}%` }}
                    className="bg-rose-500 h-full transition-all duration-300"
                    title={`-${linesDeleted} deletions`}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5 pt-1 text-center font-mono">
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line">
                    <span className="text-[10px] rm-muted block uppercase font-sans font-medium">Additions</span>
                    <span className="text-base font-bold text-emerald-600 dark:text-workspace-success mt-0.5 block">+{linesAdded}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line">
                    <span className="text-[10px] rm-muted block uppercase font-sans font-medium">Deletions</span>
                    <span className="text-base font-bold text-rose-600 dark:text-workspace-error mt-0.5 block">-{linesDeleted}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line">
                    <span className="text-[10px] rm-muted block uppercase font-sans font-medium">Net Delta</span>
                    <span className="text-base font-bold text-slate-900 dark:text-workspace-ink mt-0.5 block">
                      {linesAdded - linesDeleted > 0 ? `+${linesAdded - linesDeleted}` : linesAdded - linesDeleted}
                    </span>
                  </div>
                </div>
              </div>

              {/* Structural Metrics & Signals Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="vercel-card p-4">
                  <span className="text-[11px] rm-muted font-semibold uppercase block">Files Touched</span>
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-workspace-ink mt-1">
                    {result.features.files_changed ?? 1}
                  </div>
                  <span className="text-[10px] rm-muted font-mono truncate block mt-0.5">
                    {result.features.languages_affected?.join(', ') || 'Code'}
                  </span>
                </div>

                <div className="vercel-card p-4">
                  <span className="text-[11px] rm-muted font-semibold uppercase block">Diff Hunks</span>
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-workspace-ink mt-1">
                    {result.features.hunks_count ?? 1}
                  </div>
                  <span className="text-[10px] rm-muted block mt-0.5">Change regions</span>
                </div>

                <div className="vercel-card p-4">
                  <span className="text-[11px] rm-muted font-semibold uppercase block">Change Entropy</span>
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-workspace-ink mt-1">
                    {typeof entropy === 'number' ? entropy.toFixed(2) : '0.00'}
                  </div>
                  <span className="text-[10px] rm-muted block mt-0.5">{entropyLevel}</span>
                </div>

                <div className="vercel-card p-4">
                  <span className="text-[11px] rm-muted font-semibold uppercase block">Max File Size</span>
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-workspace-ink mt-1">
                    {result.features.max_file_changes ?? totalChurn}
                  </div>
                  <span className="text-[10px] rm-muted block mt-0.5">Peak churn file</span>
                </div>
              </div>

              {/* Safety & Completeness Checklist */}
              <div className="vercel-card p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider rm-muted">
                  Engineering Safety Checklist
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line flex items-center space-x-2">
                    {result.features.has_test_changes ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-workspace-success shrink-0" />
                    ) : (
                      <X className="w-3.5 h-3.5 rm-muted shrink-0" />
                    )}
                    <span className={result.features.has_test_changes ? 'text-slate-900 dark:text-workspace-ink font-semibold' : 'rm-muted'}>
                      Tests Included
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line flex items-center space-x-2">
                    {result.features.has_doc_changes ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-workspace-success shrink-0" />
                    ) : (
                      <X className="w-3.5 h-3.5 rm-muted shrink-0" />
                    )}
                    <span className={result.features.has_doc_changes ? 'text-slate-900 dark:text-workspace-ink font-semibold' : 'rm-muted'}>
                      Docs Updated
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line flex items-center space-x-2">
                    {result.features.has_config_changes ? (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    ) : (
                      <Check className="w-3.5 h-3.5 rm-muted shrink-0" />
                    )}
                    <span className="text-slate-700 dark:text-workspace-secondary font-medium">
                      {result.features.has_config_changes ? 'Config Changed' : 'Config Intact'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line flex items-center space-x-2">
                    {result.features.has_import_changes ? (
                      <Info className="w-3.5 h-3.5 text-slate-700 dark:text-workspace-secondary shrink-0" />
                    ) : (
                      <Check className="w-3.5 h-3.5 rm-muted shrink-0" />
                    )}
                    <span className="text-slate-700 dark:text-workspace-secondary font-medium">
                      {result.features.has_import_changes ? 'Imports Modified' : 'Imports Intact'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Modified Files Table */}
              {result.features.file_paths && result.features.file_paths.length > 0 && (
                <div className="vercel-card p-5 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider rm-muted">
                    Modified File Locations ({result.features.file_paths.length})
                  </h3>
                  <div className="space-y-1.5 font-mono text-xs">
                    {(result.features.file_paths as string[]).map((p: string, idx: number) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line text-slate-800 dark:text-workspace-ink truncate">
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
