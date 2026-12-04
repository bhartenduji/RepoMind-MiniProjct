import React, { useState } from 'react';
import {
  ShieldAlert,
  Play,
  Gauge,
  Share2,
  FlaskConical,
  RefreshCw
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import { api } from '../services/api';
import { ImpactAnalysisResponse, RiskAnalysisResponse } from '../types';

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
  const [selectedRepoId, setSelectedRepoId] = useState<string>(() => {
    return propRepoId || localStorage.getItem('repomind_active_repo') || '';
  });
  const [diffText, setDiffText] = useState('');
  const [loading, setLoading] = useState(false);
  const [risk, setRisk] = useState<RiskAnalysisResponse | null>(null);
  const [impact, setImpact] = useState<ImpactAnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async () => {
    if (!diffText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const [riskRes, impactRes] = await Promise.allSettled([
        api.intelligence.risk({ diff_text: diffText }),
        api.intelligence.impact({ diff_text: diffText, repository_id: selectedRepoId || undefined }),
      ]);

      if (riskRes.status === 'fulfilled') setRisk(riskRes.value);
      if (impactRes.status === 'fulfilled') setImpact(impactRes.value);
    } catch (err: any) {
      setError(err.message || 'Impact and risk evaluation failed');
    } finally {
      setLoading(false);
    }
  };

  const getRiskBadge = (cat: string) => {
    switch (cat.toUpperCase()) {
      case 'CRITICAL':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'HIGH':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'MEDIUM':
        return 'bg-[#E6F5F3] text-[#008C87] border-[#008C87]/20';
      default:
        return 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]';
    }
  };

  const signalChartData = risk?.signals
    ? Object.entries(risk.signals).map(([key, value]) => ({
        signal: key.replace(/_/g, ' '),
        value: typeof value === 'number' ? Math.min(1.0, Math.max(0, value)) : null,
      }))
    : [];

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#008C87] mb-1">
            <span className="w-2 h-2 rounded-full bg-[#008C87]" />
            <span>BLAST RADIUS & RISK PROBABILITY</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#102033] flex items-center space-x-2.5">
            <ShieldAlert className="w-7 h-7 text-[#008C87]" />
            <span>Change Impact &amp; Engineering Risk Scoring</span>
          </h1>
          <p className="text-sm text-[#526477] mt-1">
            Compute change blast radius across downstream dependency chains and evaluate 7 weighted engineering risk signals.
          </p>
        </div>

        <button type="button" onClick={() => { setDiffText(SAMPLE_IMPACT_DIFF); setRisk(null); setImpact(null); setError(null); }} className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold cursor-pointer">Load Sample</button>
        <button
          onClick={handleAnalyze}
          disabled={loading || !diffText.trim()}
          className="btn-teal flex items-center space-x-2 cursor-pointer disabled:opacity-50"
        >
          {loading ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Tracing Downstream AST Graph...</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Calculate Blast Radius &amp; Risk</span>
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left: Diff Input */}
        <div className="repomind-card p-6 flex flex-col space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <span className="text-xs font-bold text-[#102033] uppercase tracking-wider">
              Proposed Patch Diff
            </span>
            <span className="text-xs font-mono text-[#526477]">
              Target Repo: {selectedRepoId || 'global'}
            </span>
          </div>

          <textarea
            rows={12}
            value={diffText}
            onChange={(e) => setDiffText(e.target.value)}
            placeholder="Paste git diff..."
            className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl p-3 font-mono text-xs text-[#102033] focus:outline-none focus:border-[#008C87] leading-relaxed resize-none flex-1"
          />
        </div>

        {/* Right: Risk Score Card */}
        <div className="repomind-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2">
              <Gauge className="w-4 h-4 text-[#008C87]" />
              <span>Engineering Risk Assessment</span>
            </h3>
            {risk && (
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold uppercase border ${getRiskBadge(risk.category)}`}>
                {risk.category} RISK
              </span>
            )}
          </div>

          {!risk ? (
            <div className="py-24 text-center text-[#8491A3] text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6F5F3] text-[#008C87] flex items-center justify-center">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <p className="max-w-xs text-[#526477]">
                Calculate blast radius to generate the 7-signal risk breakdown.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {/* Overall Score */}
              <div className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl flex items-center justify-between">
                <div>
                  <span className="text-[#526477] text-[11px] font-semibold uppercase">Explainable Risk Score</span>
                  <div className="text-3xl font-bold font-mono text-[#102033] mt-0.5">
                    {(risk.score * 100).toFixed(1)} / 100
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[#526477] text-[11px] font-semibold uppercase">Confidence</span>
                  <div className="text-lg font-mono text-[#008C87] font-bold mt-0.5">
                    {risk.confidence != null ? Math.round(risk.confidence * 100) + '%' : 'Unavailable'}
                  </div>
                </div>
              </div>

              {/* Signals Bar Chart */}
              <div>
                <span className="text-[11px] font-bold text-[#526477] uppercase tracking-wider">
                  Weighted Signal Breakdown (0.0 - 1.0)
                </span>
                <div className="h-44 mt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={signalChartData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                      <XAxis dataKey="signal" tick={{ fill: '#526477', fontSize: 10 }} interval={0} angle={-25} textAnchor="end" />
                      <YAxis tick={{ fill: '#526477', fontSize: 10 }} domain={[0, 1]} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#ffffff', borderColor: '#E0E6ED', borderRadius: '12px', color: '#102033', fontSize: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}
                      />
                      <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                        {signalChartData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.value == null ? '#94a3b8' : entry.value > 0.7 ? '#e11d48' : entry.value > 0.4 ? '#d97706' : '#008C87'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {risk.limitations && risk.limitations.length > 0 && (
                <div className="p-3 bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl text-[#526477] text-[11px]">
                  <strong>Model Limitations:</strong> {risk.limitations.join('; ')}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Downstream Blast Radius Section */}
      {impact && (
        <div className="repomind-card p-6 space-y-4">
          <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2">
            <Share2 className="w-4 h-4 text-[#008C87]" />
            <span>Dependency Blast Radius &amp; Impact Map</span>
          </h3>

          <p className="text-xs text-[#102033] bg-[#F5F7FA] p-3.5 rounded-2xl border border-[#E0E6ED] leading-relaxed">
            {impact.impact_summary}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {/* Directly Changed Files */}
            <div className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2">
              <span className="font-bold text-[#526477] uppercase tracking-wider text-[10px]">
                Directly Changed ({impact.changed_files.length})
              </span>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {impact.changed_files.map((f: any, i: number) => (
                  <div key={i} className="font-mono text-[#102033] truncate">
                    {f.path || f}
                  </div>
                ))}
              </div>
            </div>

            {/* Affected Downstream Files */}
            <div className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2">
              <span className="font-bold text-[#526477] uppercase tracking-wider text-[10px]">
                Downstream Affected Files ({impact.affected_files.length})
              </span>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {impact.affected_files.length === 0 ? (
                  <div className="text-[#8491A3]">No downstream imports detected</div>
                ) : (
                  impact.affected_files.map((f: any, i: number) => (
                    <div key={i} className="font-mono text-amber-700 truncate">
                      {f.path || f}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Affected Test Suites */}
            <div className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2">
              <span className="font-bold text-[#526477] uppercase tracking-wider text-[10px]">
                Correlated Test Suites ({impact.affected_tests.length})
              </span>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {impact.affected_tests.length === 0 ? (
                  <div className="text-[#8491A3]">No test coverage mapped for changed lines</div>
                ) : (
                  impact.affected_tests.map((t: any, i: number) => (
                    <div key={i} className="font-mono text-[#15803D] truncate flex items-center space-x-1.5">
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
