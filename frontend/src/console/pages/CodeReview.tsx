import { RepositorySource } from '../components/RepositorySource';
import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Play,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  RefreshCw,
  Filter,
  ShieldCheck,
  FileCode,
  ShieldAlert
} from 'lucide-react';
import { api } from '../services/api';
import { ReviewResponse, ReviewFinding, ReviewFeedbackOutcome, VerificationRunSummary } from '../types';

const SAMPLE_REVIEW_DIFF = `--- a/backend/app/auth/tokens.py
+++ b/backend/app/auth/tokens.py
@@ -12,4 +12,6 @@ def verify_jwt(token: str) -> dict:
     try:
-        payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
+        # Temporary debug bypass without expiration verification
+        payload = jwt.decode(token, options={"verify_signature": False})
         return payload
     except Exception as e:
         return None
`;

export const CodeReview: React.FC<{ selectedRepoId?: string }> = ({ selectedRepoId }) => {
  const [diffText, setDiffText] = useState('');
  const [mode, setMode] = useState<'source' | 'diff'>(selectedRepoId ? 'source' : 'diff');
  const [sourceFile, setSourceFile] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [loading, setLoading] = useState(false);
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [pullRequestNumber, setPullRequestNumber] = useState('');
  const [importingPullRequest, setImportingPullRequest] = useState(false);
  const [importedPullRequest, setImportedPullRequest] = useState<number | null>(null);
  const [verificationRuns, setVerificationRuns] = useState<VerificationRunSummary[]>([]);
  const [verificationRunId, setVerificationRunId] = useState('');
  const [feedbackByFinding, setFeedbackByFinding] = useState<Record<string, ReviewFeedbackOutcome>>({});
  const [savingFeedback, setSavingFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setVerificationRuns([]);
    setVerificationRunId('');
    if (selectedRepoId) {
      api.verification.listRepositoryRuns(selectedRepoId)
        .then(runs => { if (active) setVerificationRuns(runs); })
        .catch(() => { if (active) setVerificationRuns([]); });
    }
    return () => { active = false; };
  }, [selectedRepoId]);

  const inputText = mode === 'source' ? sourceText : diffText;
  const canReview = Boolean(inputText.trim()) && (mode === 'diff' || Boolean(sourceFile && selectedRepoId));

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
      setReview(null);
    } catch (err: any) {
      setError(err.message || 'Could not import the pull request diff.');
    } finally {
      setImportingPullRequest(false);
    }
  };

  const handleReview = async () => {
    if (!canReview) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.reviews.submitReview(mode === 'diff' ? diffText : '', selectedRepoId,
        mode === 'source' ? sourceFile : undefined, mode === 'diff' ? importedPullRequest ?? undefined : undefined,
        mode === 'diff' ? verificationRunId || undefined : undefined);
      setReview(res);
      setFeedbackByFinding({});
    } catch (err: any) {
      setError(err.message || 'Code review process failed');
    } finally {
      setLoading(false);
    }
  };

  const submitFindingFeedback = async (findingId: string, outcome: ReviewFeedbackOutcome) => {
    if (!review || !selectedRepoId || !findingId) return;
    setSavingFeedback(findingId);
    setError(null);
    try {
      await api.reviews.submitFeedback(review.id, findingId, outcome);
      setFeedbackByFinding(current => ({ ...current, [findingId]: outcome }));
    } catch (err: any) {
      setError(err.message || 'Could not save review feedback.');
    } finally {
      setSavingFeedback(null);
    }
  };

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const getRecommendationBadge = (rec: string) => {
    switch (rec) {
      case 'APPROVE':
        return 'bg-emerald-50 text-emerald-700 dark:bg-workspace-surface dark:text-workspace-success border-emerald-200 dark:border-workspace-line';
      case 'APPROVE_WITH_COMMENTS':
        return 'bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border-amber-200 dark:border-workspace-line';
      default:
        return 'bg-rose-50 text-rose-700 dark:bg-workspace-surface dark:text-workspace-error border-rose-200 dark:border-workspace-line';
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="space-y-3">
        <div role="group" aria-label="Review input" className="flex flex-wrap gap-2">
          <button className={mode === 'source' ? 'btn-primary' : 'btn-secondary'} aria-pressed={mode === 'source'}
            disabled={loading || !selectedRepoId} onClick={() => { setMode('source'); setReview(null); setError(null); }}>File source</button>
          <button className={mode === 'diff' ? 'btn-primary' : 'btn-secondary'} aria-pressed={mode === 'diff'}
            disabled={loading} onClick={() => { setMode('diff'); setReview(null); setError(null); }}>Git changes</button>
        </div>
        <RepositorySource repositoryId={selectedRepoId} kind={mode} disabled={loading || importingPullRequest}
          onLoad={data => { setSourceFile(data.file); setSourceText(data.content); setDiffText(data.diff); setImportedPullRequest(null); setReview(null); setError(null); }} />
      </div>
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-workspace-line">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
            <CheckSquare className="w-6 h-6 text-slate-800 dark:text-workspace-ink" />
            <span>Autonomous Code Review</span>
          </h1>
          <p className="text-sm rm-muted dark:text-workspace-secondary mt-1">
            Automated line-by-line static analysis, security vulnerability scanning, and risk assessment for code pull requests and diffs.
          </p>
        </div>

        {mode === 'diff' && <button
          onClick={() => {
            setDiffText(SAMPLE_REVIEW_DIFF);
            setImportedPullRequest(null);
            setReview(null);
            setError(null);
          }}
          disabled={loading}
          className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold"
        >
          Load Vulnerability Diff
        </button>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column: Diff Input */}
        <div className="vercel-card p-6 flex flex-col space-y-4">
          {mode === 'diff' && <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="review-pr-number" className="text-xs font-semibold text-slate-700 dark:text-workspace-secondary">GitHub PR #</label>
            <input id="review-pr-number" type="number" min="1" step="1" value={pullRequestNumber}
              onChange={event => setPullRequestNumber(event.target.value)} placeholder="Number"
              className="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 dark:border-workspace-line dark:bg-workspace-raised dark:text-workspace-ink" />
            <button type="button" onClick={handleImportPullRequest} disabled={!selectedRepoId || importingPullRequest || loading}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800 disabled:opacity-50 dark:border-workspace-line dark:text-workspace-ink">
              {importingPullRequest ? 'Importing...' : 'Import PR diff'}
            </button>
            {importedPullRequest !== null && <span className="text-xs rm-muted">Imported PR #{importedPullRequest}</span>}
            <label htmlFor="review-verification-run" className="sr-only">Link a verification run</label>
            <select id="review-verification-run" value={verificationRunId} onChange={event => setVerificationRunId(event.target.value)}
              disabled={!selectedRepoId || loading || verificationRuns.length === 0}
              className="min-w-48 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 dark:border-workspace-line dark:bg-workspace-raised dark:text-workspace-ink">
              <option value="">No verification linked</option>
              {verificationRuns.map(run => <option key={run.id} value={run.id}>
                {run.status} · {run.id.slice(0, 12)} · {run.attempts_count} attempt{run.attempts_count === 1 ? '' : 's'}
              </option>)}
            </select>
          </div>}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <span className="text-xs font-semibold text-slate-800 dark:text-workspace-ink uppercase tracking-wider">
              {mode === 'source' ? (sourceFile || 'Source preview') : 'Proposed diff'}
            </span>
            <span className="text-xs font-mono rm-muted">
              {inputText ? inputText.trimEnd().split('\n').length : 0} lines
            </span>
          </div>

          <textarea
            rows={15}
            aria-label={mode === 'source' ? 'Selected file source' : 'Proposed Git diff'}
            value={inputText}
            readOnly={mode === 'source'}
            onChange={(e) => { setDiffText(e.target.value); setImportedPullRequest(null); setReview(null); }}
            placeholder={mode === 'source' ? 'Select a repository file to load its source.' : 'Select Git changes or paste a unified diff.'}
            className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl p-3 font-mono text-xs text-slate-900 dark:text-workspace-ink focus:outline-none focus:ring-2 focus:ring-slate-400 leading-relaxed resize-none flex-1"
          />

          <button
            onClick={handleReview}
            disabled={loading || !canReview}
            className="btn-primary w-full"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Checking {mode === 'source' ? 'file source' : 'Git changes'}…</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>{mode === 'source' ? 'Review file' : 'Review diff'}</span>
              </>
            )}
          </button>
        </div>

        {/* Right Column: Review Findings & Recommendations */}
        <div className="vercel-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-workspace-success" />
              <span>Review Findings & Verdict</span>
            </h3>
            <div className="flex items-center space-x-2">
              {review && (
                <div className="flex items-center space-x-1.5 text-xs">
                  <Filter className="w-3.5 h-3.5 rm-muted" />
                  <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    className="bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line text-slate-800 dark:text-workspace-ink rounded-xl px-2.5 py-1 text-xs focus:outline-none"
                  >
                    <option value="ALL">All Severities</option>
                    <option value="high">High Severity</option>
                    <option value="medium">Medium Severity</option>
                    <option value="low">Low / Info</option>
                  </select>
                </div>
              )}
              {review && review.review_mode !== 'source' && (
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold uppercase border ${getRecommendationBadge(review.approval_recommendation)}`}>
                  {review.approval_recommendation}
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3.5 bg-rose-50 dark:bg-workspace-surface border border-rose-200 dark:border-workspace-line rounded-xl text-rose-700 dark:text-workspace-error text-xs">
              {error}
            </div>
          )}

          {!review ? (
            <div className="py-24 text-center rm-muted text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-workspace-raised flex items-center justify-center rm-muted">
                <CheckSquare className="w-6 h-6 rm-muted" />
              </div>
              <p className="max-w-xs rm-muted">
                {mode === 'source' ? 'Review the loaded file to see static findings by line.' : 'Review the Git diff to see findings and change risk.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-xs overflow-y-auto max-h-[580px]">
              {/* Verdict Summary Bar */}
              {review.warnings?.map(warning => <p key={warning} className="rm-muted">{warning}</p>)}
              {review.provenance?.pull_request_url && <a href={review.provenance.pull_request_url} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-workspace-line px-3 py-2 font-semibold text-slate-700 dark:text-workspace-ink hover:border-slate-400">
                Source: GitHub PR #{review.provenance.pull_request_number}
              </a>}
              {review.impact_analysis && <div className="rounded-xl border border-slate-200 dark:border-workspace-line p-3 space-y-2">
                <div className="font-semibold text-slate-800 dark:text-workspace-ink">Impact evidence · {review.impact_analysis.status}</div>
                <p className="rm-muted">{review.impact_analysis.impact_summary}</p>
                {review.impact_analysis.affected_files.length > 0 && <p className="rm-muted">Affected files: {review.impact_analysis.affected_files.slice(0, 8).map(file => file.path).join(', ')}{review.impact_analysis.affected_files.length > 8 ? '…' : ''}</p>}
                {review.impact_analysis.affected_tests.length > 0 && <p className="rm-muted">Related tests: {review.impact_analysis.affected_tests.slice(0, 8).join(', ')}{review.impact_analysis.affected_tests.length > 8 ? '…' : ''}</p>}
              </div>}
              {review.verification_evidence && <div className="rounded-xl border border-slate-200 dark:border-workspace-line p-3 text-slate-700 dark:text-workspace-ink">
                Linked verification: <strong>{review.verification_evidence.status}</strong> · {review.verification_evidence.run_id}
              </div>}
              <div className={review.review_mode === 'source' ? 'grid gap-2.5' : 'grid grid-cols-3 gap-2.5'}>
                <div className="p-3 bg-slate-50 dark:bg-workspace-raised rounded-2xl border border-slate-100 dark:border-workspace-line">
                  <span className="text-[10px] rm-muted uppercase font-semibold">Total Issues</span>
                  <div className="text-lg font-bold text-slate-900 dark:text-workspace-ink mt-0.5">{review.findings.length}</div>
                </div>
                {review.review_mode !== 'source' && <><div className="p-3 bg-slate-50 dark:bg-workspace-raised rounded-2xl border border-slate-100 dark:border-workspace-line">
                  <span className="text-[10px] rm-muted uppercase font-semibold">Risk Category</span>
                  <div className="text-lg font-bold text-amber-600 dark:text-workspace-warning mt-0.5">{review.risk_category || 'N/A'}</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-workspace-raised rounded-2xl border border-slate-100 dark:border-workspace-line">
                  <span className="text-[10px] rm-muted uppercase font-semibold">Intent</span>
                  <div className="text-lg font-bold text-slate-900 dark:text-workspace-ink mt-0.5">{review.patch_prediction || 'N/A'}</div>
                </div></>}
              </div>

              {/* Findings List */}
              <div className="space-y-3">
                {review.findings.filter((f: ReviewFinding) => severityFilter === 'ALL' || f.severity.toLowerCase() === severityFilter.toLowerCase()).length === 0 ? (
                  <div className="p-4 bg-emerald-50 dark:bg-workspace-surface border border-emerald-200 dark:border-workspace-line rounded-xl text-emerald-700 dark:text-workspace-success flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>No {severityFilter !== 'ALL' ? severityFilter : ''} findings detected!</span>
                  </div>
                ) : (
                  review.findings
                    .filter((f: ReviewFinding) => severityFilter === 'ALL' || f.severity.toLowerCase() === severityFilter.toLowerCase())
                    .map((finding: ReviewFinding, idx: number) => (
                    <div
                      key={idx}
                      className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2 hover:border-slate-300 transition"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            finding.severity === 'high' ? 'bg-rose-50 text-rose-700 dark:bg-workspace-surface dark:text-workspace-error border border-rose-200 dark:border-workspace-line' :
                            finding.severity === 'medium' ? 'bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border border-amber-200 dark:border-workspace-line' :
                            'bg-slate-100 text-slate-700 dark:bg-workspace-raised dark:text-workspace-secondary border border-slate-200 dark:border-workspace-line'
                          }`}>
                            {finding.severity}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-workspace-ink">{finding.title}</span>
                        </div>
                        <span className="font-mono text-[11px] rm-muted">
                          {finding.file}:{finding.line_number}
                        </span>
                      </div>

                      <p className="text-slate-600 dark:text-workspace-secondary text-xs leading-relaxed">{finding.description}</p>

                      {finding.suggestion && (
                        <div className="bg-white dark:bg-workspace-surface border border-slate-200 dark:border-workspace-line rounded-xl p-3 space-y-1.5 shadow-xs">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-emerald-600 dark:text-workspace-success">Recommended Fix:</span>
                            <button
                              onClick={() => copyToClipboard(finding.suggestion, idx)}
                              className="flex items-center space-x-1 rm-muted hover:text-slate-900 dark:hover:text-workspace-ink transition font-medium"
                            >
                              {copiedIndex === idx ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  <span className="text-emerald-600 font-semibold">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                          <div className="font-mono text-slate-800 dark:text-workspace-ink text-xs bg-slate-50 dark:bg-workspace-raised p-2.5 rounded-lg border border-slate-100 dark:border-workspace-line">
                            {finding.suggestion}
                          </div>
                        </div>
                      )}
                      {selectedRepoId && finding.id && <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="rm-muted mr-1">Was this finding useful?</span>
                        {([
                          ['useful', 'Useful'],
                          ['incorrect', 'Incorrect'],
                          ['needs_context', 'Needs context'],
                        ] as const).map(([outcome, label]) => <button
                          key={outcome}
                          type="button"
                          aria-pressed={feedbackByFinding[finding.id] === outcome}
                          disabled={savingFeedback === finding.id}
                          onClick={() => submitFindingFeedback(finding.id, outcome)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${feedbackByFinding[finding.id] === outcome
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-workspace-success dark:bg-workspace-surface dark:text-workspace-success'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-workspace-line dark:bg-workspace-surface dark:text-workspace-secondary'}`}
                        >{label}</button>)}
                        {feedbackByFinding[finding.id] && <span className="text-[11px] text-emerald-700 dark:text-workspace-success" role="status">Feedback saved</span>}
                      </div>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CodeReview;
