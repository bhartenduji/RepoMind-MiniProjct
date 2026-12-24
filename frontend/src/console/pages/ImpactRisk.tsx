import { RepositorySource } from '../components/RepositorySource';
import { CloudAssistanceOption, CloudAssistanceResult } from '../components/CloudAssistance';
import React, { useState } from 'react';
import {
  ShieldAlert,
  Play,
  Gauge,
  Share2,
  AlertTriangle,
  CheckCircle,
  FileCode,
  Layers,
  FlaskConical,
  RefreshCw,
  Info
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import { api } from '../services/api';
import { ImpactAnalysisResponse, RiskAnalysisResponse } from '../types';
import { AnalysisProvenanceCard } from '../components/AnalysisProvenanceCard';

const SAMPLE_IMPACT_DIFF = `--- a/backend/app/knowledge/retriever.py
+++ b/backend/app/knowledge/retriever.py
@@ -10,6 +10,10 @@ class KnowledgeRetriever:
     def __init__(self, vector_store, db_session):
         self.vector_store = vector_store
         self.db_session = db_session
+        # Added breaking signature change
+        self.enable_cache = True
+        self.cache_ttl = 300
+
     def search(self, query: str, k: int = 5):
         pass
`;

interface ImpactRiskProps {
  selectedRepoId?: string;
}

export const ImpactRisk: React.FC<ImpactRiskProps> = ({ selectedRepoId: propRepoId }) => {
  const selectedRepoId = propRepoId || '';
  const [diffText, setDiffText] = useState('');
  const [explainRisk, setExplainRisk] = useState(false);
  const [loading, setLoading] = useState(false);
  const [risk, setRisk] = useState<RiskAnalysisResponse | null>(null);
  const [impact, setImpact] = useState<ImpactAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async () => {
    if (!diffText.trim()) return;
    setLoading(true);
    setExplainRisk(false);
    setError(null);
    setRisk(null);
    setImpact(null);
    try {
      const [riskRes, impactRes] = await Promise.allSettled([
        api.intelligence.risk({ diff_text: diffText, repository_id: selectedRepoId || undefined, use_llm: explainRisk }),
        api.intelligence.impact({ diff_text: diffText, repository_id: selectedRepoId || undefined }),
      ]);

      if (riskRes.status === 'fulfilled') setRisk(riskRes.value);
      if (impactRes.status === 'fulfilled') setImpact(impactRes.value);
      const failures = [riskRes, impactRes].filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failures.length) setError(failures.map((f) => f.reason?.message || 'Analysis failed').join('; '));
    } catch (err: any) {
      setError(err.message || 'Impact and risk evaluation failed');
    } finally {
      setLoading(false);
    }
  };

  const getRiskBadge = (cat: string) => {
    switch (cat.toUpperCase()) {
      case 'CRITICAL':
        return 'bg-rose-50 text-rose-700 dark:bg-workspace-surface dark:text-workspace-error border-rose-200 dark:border-workspace-line';
      case 'HIGH':
        return 'bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border-amber-200 dark:border-workspace-line';
      case 'MEDIUM':
        return 'bg-slate-100 text-slate-800 dark:bg-workspace-raised dark:text-workspace-ink border-slate-200 dark:border-workspace-line';
      default:
        return 'bg-emerald-50 text-emerald-700 dark:bg-workspace-surface dark:text-workspace-success border-emerald-200 dark:border-workspace-line';
    }
  };

  const signalChartData = risk?.signals
    ? Object.entries(risk.signals).map(([key, value]) => ({
        signal: key.replace(/_/g, ' '),
        value: typeof value === 'number' ? Math.min(1.0, value) : Number((value as any)?.normalized_value ?? 0),
      }))
    : [];

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <RepositorySource key={selectedRepoId || "none"} repositoryId={selectedRepoId} kind="diff" onLoad={data => { setDiffText(data.diff); setRisk(null); setImpact(null); }} />
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-workspace-line">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
            <ShieldAlert className="w-6 h-6 text-slate-800 dark:text-workspace-ink" />
            <span>Change Impact & Engineering Risk Scoring</span>
          </h1>
          <p className="text-sm rm-muted dark:text-workspace-secondary mt-1">
            Compute change blast radius across downstream dependency chains and evaluate 7 weighted engineering risk signals.
          </p>
        </div>

        <button
          onClick={handleAnalyze}
          disabled={loading || !diffText.trim()}
          className="btn-primary"
        >
          {loading ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Tracing Downstream AST Graph...</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Calculate Blast Radius & Risk</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left: Diff Input */}
        <div className="vercel-card p-6 flex flex-col space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <span className="text-xs font-semibold text-slate-800 dark:text-workspace-ink uppercase tracking-wider">
              Proposed Patch Diff
            </span>
            <span className="text-xs font-mono rm-muted">
              Target Repo: {selectedRepoId || 'global'}
            </span>
          </div>

          <textarea
            rows={12}
            value={diffText}
            onChange={(e) => setDiffText(e.target.value)}
            placeholder="Paste git diff..."
            className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl p-3 font-mono text-xs text-slate-900 dark:text-workspace-ink focus:outline-none focus:ring-2 focus:ring-slate-400 leading-relaxed resize-none flex-1"
          />
          <CloudAssistanceOption checked={explainRisk} onChange={setExplainRisk} disabled={loading}
            shared="Shares the calculated risk score and signal values with the configured provider." />
        </div>

        {/* Right: Risk Score Card */}
        <div className="vercel-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
              <Gauge className="w-4 h-4 text-slate-700 dark:text-workspace-secondary" />
              <span>Engineering Risk Assessment</span>
            </h3>
            {risk && (
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold uppercase border ${getRiskBadge(risk.category)}`}>
                {risk.category} RISK
              </span>
            )}
          </div>

          {!risk ? (
            <div className="py-24 text-center rm-muted text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-workspace-raised flex items-center justify-center rm-muted">
                <ShieldAlert className="w-6 h-6 rm-muted" />
              </div>
              <p className="max-w-xs rm-muted">
                Calculate blast radius to generate the 7-signal risk breakdown.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {/* Overall Score */}
              <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl flex items-center justify-between">
                <div>
                  <span className="rm-muted text-[11px] font-semibold uppercase">Explainable Risk Score</span>
                  <div className="text-3xl font-bold font-mono text-slate-900 dark:text-workspace-ink mt-0.5">
                    {(risk.score * 100).toFixed(1)} / 100
                  </div>
                </div>

                <div className="text-right">
                  <span className="rm-muted text-[11px] font-semibold uppercase">Confidence</span>
                  <div className="text-lg font-mono text-emerald-600 dark:text-workspace-success font-bold mt-0.5">
                    {risk.confidence != null ? `${(risk.confidence * 100).toFixed(0)}%`  : 'Unavailable'}
                  </div>
                </div>
              </div>

              <AnalysisProvenanceCard provenance={risk.provenance} />

              {/* Signals Bar Chart */}
              <div>
                <span className="text-[11px] font-semibold rm-muted uppercase tracking-wider">
                  Weighted Signal Breakdown (0.0 - 1.0)
                </span>
                <div className="h-44 mt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={signalChartData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                      <XAxis dataKey="signal" tick={{ fill: 'var(--plot-muted, #64748b)', fontSize: 10 }} interval={0} angle={-25} textAnchor="end" />
                      <YAxis tick={{ fill: 'var(--plot-muted, #64748b)', fontSize: 10 }} domain={[0, 1]} />
                      <Tooltip
                        contentStyle={{ backgroundColor: 'var(--plot-tooltip, #ffffff)', borderColor: 'var(--plot-outline, #e2e8f0)', borderRadius: '12px', color: 'var(--plot-label, #0f172a)', fontSize: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}
                      />
                      <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                        {signalChartData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.value > 0.7 ? '#e11d48' : entry.value > 0.4 ? '#d97706' : '#059669'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {risk.limitations && risk.limitations.length > 0 && (
                <div className="p-3 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl text-slate-600 dark:text-workspace-secondary text-[11px]">
                  <strong>Model Limitations:</strong> {risk.limitations.join('; ')}
                </div>
              )}
              <CloudAssistanceResult explanation={risk.llm_explanation} title="Cloud explanation of the risk score" />
            </div>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-workspace-line dark:bg-workspace-surface dark:text-workspace-error">
          {error}
        </div>
      )}

      {/* Downstream Blast Radius Section */}
      {impact && (
        <div className="vercel-card p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
            <Share2 className="w-4 h-4 text-slate-700 dark:text-workspace-secondary" />
            <span>Dependency Blast Radius & Impact Map</span>
          </h3>

          <p className="text-xs text-slate-700 dark:text-workspace-secondary bg-slate-50 dark:bg-workspace-raised p-3.5 rounded-2xl border border-slate-200 dark:border-workspace-line leading-relaxed">
            {impact.impact_summary}
          </p>
          <AnalysisProvenanceCard provenance={impact.provenance} />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {/* Directly Changed Files */}
            <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2">
              <span className="font-semibold rm-muted uppercase tracking-wider text-[10px]">
                Directly Changed ({impact.changed_files.length})
              </span>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {impact.changed_files.map((f: any, i: number) => (
                  <div key={i} className="font-mono text-slate-900 dark:text-workspace-ink truncate">
                    {f.path || f}
                  </div>
                ))}
              </div>
            </div>

            {/* Affected Downstream Files */}
            <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2">
              <span className="font-semibold rm-muted uppercase tracking-wider text-[10px]">
                Downstream Affected Files ({impact.affected_files.length})
              </span>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {impact.affected_files.length === 0 ? (
                  <div className="rm-muted">No downstream imports detected</div>
                ) : (
                  impact.affected_files.map((f: any, i: number) => (
                    <div key={i} className="font-mono text-amber-700 dark:text-workspace-warning truncate">
                      {f.path || f}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Affected Test Suites */}
            <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2">
              <span className="font-semibold rm-muted uppercase tracking-wider text-[10px]">
                Correlated Test Suites ({impact.affected_tests.length})
              </span>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {impact.affected_tests.length === 0 ? (
                  <div className="rm-muted">No test coverage mapped for changed lines</div>
                ) : (
                  impact.affected_tests.map((t: any, i: number) => (
                    <div key={i} className="font-mono text-emerald-700 dark:text-workspace-success truncate flex items-center space-x-1.5">
                      <FlaskConical className="w-3 h-3 shrink-0" />
                      <span>{String(t)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ImpactRisk;
