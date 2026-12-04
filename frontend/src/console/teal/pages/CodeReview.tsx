import React, { useState } from 'react';
import {
  CheckSquare,
  Play,
  CheckCircle2,
  Copy,
  Check,
  RefreshCw,
  Filter,
  ShieldCheck
} from 'lucide-react';
import { api } from '../services/api';
import { ReviewResponse, ReviewFinding } from '../types';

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
  const [loading, setLoading] = useState(false);
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');

  const handleReview = async () => {
    if (!diffText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.reviews.submitReview(diffText, selectedRepoId);
      setReview(res);
    } catch (err: any) {
      setError(err.message || 'Code review process failed');
    } finally {
      setLoading(false);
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
        return 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]';
      case 'APPROVE_WITH_COMMENTS':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-rose-50 text-rose-700 border-rose-200';
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#008C87] mb-1">
            <span className="w-2 h-2 rounded-full bg-[#008C87]" />
            <span>AI STATIC ANALYSIS // CODE REVIEW</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#102033] flex items-center space-x-2.5">
            <CheckSquare className="w-7 h-7 text-[#008C87]" />
            <span>Autonomous Code Review</span>
          </h1>
          <p className="text-sm text-[#526477] mt-1">
            Automated line-by-line static analysis, security vulnerability scanning, and risk assessment for code pull requests and diffs.
          </p>
        </div>

        <button
          onClick={() => {
            setDiffText(SAMPLE_REVIEW_DIFF);
            setReview(null);
          }}
          className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold cursor-pointer"
        >
          Load Vulnerability Diff
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column: Diff Input */}
        <div className="repomind-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <span className="text-xs font-bold text-[#102033] uppercase tracking-wider">
              Proposed Diff Submission
            </span>
            <span className="text-xs font-mono text-[#526477]">
              {diffText.split('\n').length} lines
            </span>
          </div>

          <textarea
            rows={15}
            value={diffText}
            onChange={(e) => setDiffText(e.target.value)}
            placeholder="Paste unified diff..."
            className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl p-3 font-mono text-xs text-[#102033] focus:outline-none focus:border-[#008C87] leading-relaxed resize-none flex-1"
          />

          <button
            onClick={handleReview}
            disabled={loading || !diffText.trim()}
            className="btn-teal w-full flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Running Static Rules &amp; Risk Scoring...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Run Code Review</span>
              </>
            )}
          </button>
        </div>

        {/* Right Column: Review Findings & Recommendations */}
        <div className="repomind-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-[#008C87]" />
              <span>Review Findings &amp; Verdict</span>
            </h3>
            <div className="flex items-center space-x-2">
              {review && (
                <div className="flex items-center space-x-1.5 text-xs">
                  <Filter className="w-3.5 h-3.5 text-[#526477]" />
                  <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    className="bg-[#F5F7FA] border border-[#E0E6ED] text-[#102033] rounded-xl px-2.5 py-1 text-xs focus:outline-none"
                  >
                    <option value="ALL">All Severities</option>
                    <option value="high">High Severity</option>
                    <option value="medium">Medium Severity</option>
                    <option value="low">Low / Info</option>
                  </select>
                </div>
              )}
              {review && (
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold uppercase border ${getRecommendationBadge(review.approval_recommendation)}`}>
                  {review.approval_recommendation}
                </span>
              )}
            </div>
          </div>

          {error && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs">
              {error}
            </div>
          )}

          {!review ? (
            <div className="py-24 text-center text-[#8491A3] text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6F5F3] text-[#008C87] flex items-center justify-center">
                <CheckSquare className="w-6 h-6" />
              </div>
              <p className="max-w-xs text-[#526477]">
                Submit diff to run rule checks, detect leaks, and receive fix suggestions.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-xs overflow-y-auto max-h-[580px]">
              {/* Verdict Summary Bar */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 bg-[#F5F7FA] rounded-2xl border border-[#E0E6ED]">
                  <span className="text-[10px] text-[#526477] uppercase font-bold">Total Issues</span>
                  <div className="text-lg font-bold text-[#102033] mt-0.5">{review.findings.length}</div>
                </div>
                <div className="p-3 bg-[#F5F7FA] rounded-2xl border border-[#E0E6ED]">
                  <span className="text-[10px] text-[#526477] uppercase font-bold">Risk Category</span>
                  <div className="text-lg font-bold text-[#008C87] mt-0.5">{review.risk_category || 'LOW'}</div>
                </div>
                <div className="p-3 bg-[#F5F7FA] rounded-2xl border border-[#E0E6ED]">
                  <span className="text-[10px] text-[#526477] uppercase font-bold">Intent</span>
                  <div className="text-lg font-bold text-[#102033] mt-0.5">{review.patch_prediction || 'N/A'}</div>
                </div>
              </div>

              {/* Findings List */}
              <div className="space-y-3">
                {review.findings.filter((f: ReviewFinding) => severityFilter === 'ALL' || f.severity.toLowerCase() === severityFilter.toLowerCase()).length === 0 ? (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>No {severityFilter !== 'ALL' ? severityFilter : ''} findings detected!</span>
                  </div>
                ) : (
                  review.findings
                    .filter((f: ReviewFinding) => severityFilter === 'ALL' || f.severity.toLowerCase() === severityFilter.toLowerCase())
                    .map((finding: ReviewFinding, idx: number) => (
                    <div
                      key={idx}
                      className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2 hover:border-[#008C87] transition"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            finding.severity === 'high' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                            finding.severity === 'medium' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                            'bg-[#E6F5F3] text-[#008C87] border-[#008C87]/20'
                          }`}>
                            {finding.severity}
                          </span>
                          <span className="font-semibold text-[#102033]">{finding.title}</span>
                        </div>
                        <span className="font-mono text-[11px] text-[#526477]">
                          {finding.file}:{finding.line_number}
                        </span>
                      </div>

                      <p className="text-[#526477] text-xs leading-relaxed">{finding.description}</p>

                      {finding.suggestion && (
                        <div className="bg-white border border-[#E0E6ED] rounded-xl p-3 space-y-1.5 shadow-xs">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#008C87]">Recommended Fix:</span>
                            <button
                              onClick={() => copyToClipboard(finding.suggestion, idx)}
                              className="flex items-center space-x-1 text-[#526477] hover:text-[#102033] transition font-medium cursor-pointer"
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
                          <div className="font-mono text-[#102033] text-xs bg-[#F5F7FA] p-2.5 rounded-lg border border-[#E0E6ED]">
                            {finding.suggestion}
                          </div>
                        </div>
                      )}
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
