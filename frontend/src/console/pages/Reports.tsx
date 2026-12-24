import React, { useEffect, useState } from 'react';
import {
  FileText,
  Download,
  ExternalLink,
  RefreshCw,
  Layers,
  Database,
  Route,
  Activity,
  Code2,
  GitCommit,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  ShieldCheck,
  Compass,
  ChevronRight,
  Sparkles
} from 'lucide-react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  PieChart,
  Pie,
  Cell,
  Tooltip
} from 'recharts';
import { api } from '../services/api';
import { ComprehensiveRepositoryReport } from '../types';
import { MermaidViewer } from '../components/MermaidViewer';

export const Reports: React.FC<{ selectedRepoId: string }> = ({ selectedRepoId }) => {
  const [report, setReport] = useState<ComprehensiveRepositoryReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<string>('executive');

  const fetchReport = async () => {
    const repoId = selectedRepoId;
    if (!repoId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.reports.getComprehensiveReport(repoId);
      setReport(data);
    } catch (err: any) {
      setError(err.message || 'Failed to generate comprehensive repository report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [selectedRepoId]);

  const handleExportMarkdown = async () => {
    if (!report) return;
    try {
      const md = await api.reports.getReportMarkdown(report.repository_id);
      const blob = new Blob([md], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `repomind-report-${report.repository_name}-${Date.now()}.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export Markdown.');
    }
  };

  const handleExportPdf = async () => {
    if (!report) return;
    setDownloadingPdf(true);
    setError(null);
    try {
      await api.reports.downloadReportPdf(report.repository_id, report.repository_name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleExportJSON = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `repomind-report-${report.repository_name}-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleOpenHTML = () => {
    if (!report) return;
    window.open(api.reports.getReportHtmlUrl(report.repository_id), '_blank');
  };

  const sections = [
    { id: 'executive', label: 'Executive Summary', icon: Compass },
    { id: 'inventory', label: 'Inventory & Languages', icon: Layers },
    { id: 'architecture', label: 'System Architecture', icon: Activity },
    { id: 'dependencies', label: 'Modules & Coupling', icon: AlertTriangle },
    { id: 'workflows', label: 'Workflows & Data Flow', icon: Route },
    { id: 'database', label: 'Database & ER Diagram', icon: Database },
    { id: 'api', label: 'API Endpoint Catalog', icon: Code2 },
    { id: 'configuration', label: 'Configuration & Secrets', icon: ShieldCheck },
    { id: 'git', label: 'Git & Contributor Telemetry', icon: GitCommit },
    { id: 'quality', label: 'Code Quality & Testing', icon: TrendingUp },
    { id: 'security', label: 'Security Review', icon: ShieldCheck },
    { id: 'roadmap', label: 'Prioritized Roadmap', icon: CheckCircle2 },
    { id: 'limitations', label: 'Limitations & Coverage', icon: FileText },
  ];

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header & Export Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-workspace-line">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
              <FileText className="w-6 h-6 text-slate-800 dark:text-workspace-ink" />
              <span>Comprehensive Repository Technical Report</span>
            </h1>
            {report && (
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 dark:bg-workspace-raised dark:text-workspace-ink border border-slate-200 dark:border-workspace-line font-semibold">
                {report.repository_name}
              </span>
            )}
          </div>
          <p className="text-sm rm-muted dark:text-workspace-secondary mt-1">
            Authoritative, evidence-backed architectural dossier, data dictionaries, ER schemas, and prioritized roadmap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchReport}
            disabled={loading}
            className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Regenerate Report</span>
          </button>

          <button
            onClick={handleExportMarkdown}
            disabled={!report || loading}
            className="btn-secondary !py-1.5 !px-3 text-xs font-semibold"
            title="Download report in Markdown format"
          >
            <Download className="w-3.5 h-3.5 rm-muted" />
            <span>Markdown</span>
          </button>

          <button
            onClick={handleExportPdf}
            disabled={!report || loading || downloadingPdf}
            className="btn-secondary !py-1.5 !px-3 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5 rm-muted" />
            <span>{downloadingPdf ? 'Preparing PDF…' : 'Download PDF'}</span>
          </button>

          <button
            onClick={handleExportJSON}
            disabled={!report || loading}
            className="btn-secondary !py-1.5 !px-3 text-xs font-semibold"
            title="Download report JSON payload"
          >
            <Download className="w-3.5 h-3.5 rm-muted" />
            <span>JSON</span>
          </button>

          <button
            onClick={handleOpenHTML}
            disabled={!report || loading}
            className="btn-primary !py-1.5 !px-3.5 text-xs font-semibold"
            title="Open printable HTML report"
          >
            <span>View Full HTML</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-32 text-center rm-muted text-xs">
          <div className="w-6 h-6 border-2 border-slate-900 dark:border-workspace-line border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <span>Synthesizing multi-tier repository intelligence and ER diagrams...</span>
        </div>
      ) : error ? (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-workspace-surface border border-rose-200 dark:border-workspace-line text-rose-700 dark:text-workspace-error text-xs">
          {error}
        </div>
      ) : !report ? (
        <div className="py-24 text-center rm-muted text-xs flex flex-col items-center justify-center space-y-3">
          <FileText className="w-12 h-12 rm-muted dark:text-workspace-secondary" />
          <p className="rm-muted">No repository selected. Please select or register a repository in the header.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
          {/* Left Navigation Sidebar */}
          <div className="lg:col-span-1 space-y-1 vercel-card p-3 h-fit">
            <span className="text-[10px] font-bold uppercase tracking-wider rm-muted px-2 block mb-2">
              Report Sections
            </span>
            {sections.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  onClick={() => setActiveSection(sec.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-workspace-active dark:text-workspace-ink font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-workspace-secondary hover:text-slate-900 dark:hover:text-workspace-ink hover:bg-slate-100 dark:hover:bg-workspace-raised'
                  }`}
                >
                  <div className="flex items-center space-x-2 truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span className="truncate">{sec.label}</span>
                  </div>
                  {isActive && <ChevronRight className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </div>

          {/* Right Content Panel */}
          <div className="lg:col-span-3 space-y-6">
            {/* SECTION A: EXECUTIVE SUMMARY */}
            {activeSection === 'executive' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="vercel-card p-4">
                    <span className="text-[10px] uppercase font-semibold rm-muted block">Structural score</span>
                    <div className="text-2xl font-bold text-emerald-600 dark:text-workspace-success mt-1">
                      <span className="rm-gauge" style={{"--score":report.executive_summary.overall_health_score} as React.CSSProperties}><span>{report.executive_summary.overall_health_score == null ? 'Unavailable' : report.executive_summary.overall_health_score + '/100'}</span></span>
                    </div>
                    <span className="text-[11px] rm-muted block" title="100 minus 12 per detected dependency cycle, 8 per layer violation, and 3 per hotspot. Not a security rating.">Rule-based architecture heuristic</span>
                  </div>

                  <div className="vercel-card p-4">
                    <span className="text-[10px] uppercase font-semibold rm-muted block">Indexed Files</span>
                    <div className="text-2xl font-bold text-slate-900 dark:text-workspace-ink mt-1">
                      {report.executive_summary.total_files}
                    </div>
                    <span className="text-[11px] rm-muted block">
                      {report.executive_summary.total_lines.toLocaleString()} lines
                    </span>
                  </div>

                  <div className="vercel-card p-4">
                    <span className="text-[10px] uppercase font-semibold rm-muted block">Code Symbols</span>
                    <div className="text-2xl font-bold text-slate-900 dark:text-workspace-ink mt-1">
                      {report.executive_summary.total_symbols.toLocaleString()}
                    </div>
                    <span className="text-[11px] rm-muted block">Classes & functions</span>
                  </div>

                  <div className="vercel-card p-4">
                    <span className="text-[10px] uppercase font-semibold rm-muted block">Git Commits</span>
                    <div className="text-2xl font-bold text-slate-900 dark:text-workspace-ink mt-1">
                      {report.executive_summary.total_commits}
                    </div>
                    <span className="text-[11px] rm-muted block">
                      {report.executive_summary.total_contributors} authors
                    </span>
                  </div>
                </div>

                <div className="vercel-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Project Overview</h3>
                  <p className="text-xs text-slate-700 dark:text-workspace-secondary leading-relaxed">
                    {report.executive_summary.project_purpose}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {report.executive_summary.technologies.map((t: string) => (
                      <span key={t} className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-slate-100 dark:bg-workspace-raised text-slate-700 dark:text-workspace-secondary border border-slate-200 dark:border-workspace-line">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Key Findings */}
                <div className="vercel-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Key Audit Findings</h3>
                  <div className="space-y-2">
                    {report.executive_summary.key_findings_summary.map((f: string, i: number) => (
                      <div key={i} className="flex items-start space-x-2 text-xs text-slate-700 dark:text-workspace-secondary">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-900 dark:bg-workspace-active mt-1.5 shrink-0" />
                        <span>{f}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Strengths & Risks */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="vercel-card p-5 space-y-2.5">
                    <h4 className="text-xs font-bold text-emerald-700 dark:text-workspace-success flex items-center space-x-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Architecture Strengths</span>
                    </h4>
                    <div className="space-y-1.5 text-xs text-slate-700 dark:text-workspace-secondary">
                      {report.executive_summary.strengths.map((s: string, i: number) => (
                        <div key={i} className="flex items-start space-x-1.5">
                          <span className="text-emerald-600 font-bold">&bull;</span>
                          <span>{s}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="vercel-card p-5 space-y-2.5">
                    <h4 className="text-xs font-bold text-amber-700 dark:text-workspace-warning flex items-center space-x-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <span>Risks & Remediation Areas</span>
                    </h4>
                    <div className="space-y-1.5 text-xs text-slate-700 dark:text-workspace-secondary">
                      {report.executive_summary.risks.map((r: string, i: number) => (
                        <div key={i} className="flex items-start space-x-1.5">
                          <span className="text-amber-600 font-bold">&bull;</span>
                          <span>{r}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <details className="vercel-card p-6 group">
                  <summary className="cursor-pointer list-none text-sm font-bold text-slate-900 dark:text-workspace-ink">
                    Metric definitions and scope <span className="ml-2 font-mono text-[11px] rm-muted">{report.metric_version}</span>
                  </summary>
                  <dl className="mt-4 grid gap-3 text-xs">
                    {Object.entries(report.metric_definitions || {}).map(([name, metric]) => <div key={name} className="border-t border-slate-100 pt-3 dark:border-workspace-line">
                      <dt className="font-semibold text-slate-800 dark:text-workspace-ink">{name.replace(/_/g, ' ')} <span className="font-mono font-normal rm-muted">({metric.unit})</span></dt>
                      <dd className="mt-1 text-slate-600 dark:text-workspace-secondary">{metric.definition}{metric.denominator ? ` Denominator: ${metric.denominator}.` : ''}</dd>
                    </div>)}
                  </dl>
                </details>

                <section className="vercel-card p-6 space-y-3" aria-labelledby="review-feedback-heading">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 id="review-feedback-heading" className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Reviewer feedback</h3>
                    <span className="font-mono text-[11px] rm-muted">{report.review_feedback.feedback_version}</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div><strong className="block text-lg text-slate-900 dark:text-workspace-ink">{report.review_feedback.votes_total}</strong><span className="text-[11px] rm-muted">votes</span></div>
                    <div><strong className="block text-lg text-emerald-700 dark:text-workspace-success">{report.review_feedback.outcome_counts.useful}</strong><span className="text-[11px] rm-muted">useful</span></div>
                    <div><strong className="block text-lg text-rose-700 dark:text-workspace-error">{report.review_feedback.outcome_counts.incorrect}</strong><span className="text-[11px] rm-muted">incorrect</span></div>
                    <div><strong className="block text-lg text-amber-700 dark:text-workspace-warning">{report.review_feedback.outcome_counts.needs_context}</strong><span className="text-[11px] rm-muted">needs context</span></div>
                  </div>
                  <p className="text-xs rm-muted">{report.review_feedback.interpretation}</p>
                </section>
              </div>
            )}

            {/* SECTION B: INVENTORY */}
            {activeSection === 'inventory' && (
              <div className="space-y-5">
                <div className="vercel-card p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Language Distribution</h3>
                  <div className="space-y-3">
                    {Object.entries(report.inventory.language_distribution).map(([lang, count]: [string, any]) => {
                      const num = typeof count === 'number' ? count : Number(count) || 0;
                      const pct = Math.round((num / Math.max(1, report.inventory.total_files)) * 100);
                      return (
                        <div key={lang} className="space-y-1">
                          <div className="flex justify-between text-xs font-mono">
                            <span className="text-slate-800 dark:text-workspace-ink font-semibold">{lang}</span>
                            <span className="rm-muted">{num} files ({pct}%)</span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-workspace-raised rounded-full h-2 overflow-hidden border border-slate-200 dark:border-workspace-line">
                            <div className="bg-slate-900 dark:bg-workspace-active h-2 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {report.inventory.dependencies.length > 0 && (
                  <div className="vercel-card p-6 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Declared External Dependencies</h3>
                    <div className="flex flex-wrap gap-2">
                      {report.inventory.dependencies.map((dep: string, idx: number) => (
                        <span key={idx} className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line text-xs font-mono text-slate-800 dark:text-workspace-ink">
                          {dep}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SECTION C: SYSTEM ARCHITECTURE */}
            {activeSection === 'architecture' && (
              <div className="space-y-5">
                <div className="vercel-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">System Architecture Overview Diagram</h3>
                  <MermaidViewer chart={report.architecture.system_architecture_diagram} title="System Architecture Overview" />
                </div>
              </div>
            )}

            {/* SECTION D: MODULES & COUPLING */}
            {activeSection === 'dependencies' && (
              <div className="space-y-5">
                <div className="vercel-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Package Boundaries & Dependency Flow</h3>
                  <MermaidViewer chart={report.module_dependencies.module_dependency_diagram} title="Package Boundaries & Dependency Flow" />
                </div>

                {report.module_dependencies.circular_dependencies.length > 0 ? (
                  <div className="bg-rose-50 dark:bg-workspace-surface border border-rose-200 dark:border-workspace-line rounded-2xl p-5 space-y-2">
                    <h4 className="text-xs font-bold text-rose-700 dark:text-workspace-error">Detected Circular Dependencies</h4>
                    {report.module_dependencies.circular_dependencies.map((cycle: any, i: number) => (
                      <div key={i} className="text-xs font-mono text-slate-800 dark:text-workspace-ink">
                        {Array.isArray(cycle) ? cycle.join(' → ') : String(cycle)}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-workspace-surface border border-emerald-200 dark:border-workspace-line text-xs text-emerald-700 dark:text-workspace-success flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>No circular dependency cycles detected across modules.</span>
                  </div>
                )}
              </div>
            )}

            {/* SECTION E: WORKFLOWS & DATA FLOW */}
            {activeSection === 'workflows' && (
              <div className="space-y-5">
                <div className="vercel-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Request & Data Flow Sequence Diagram</h3>
                  <MermaidViewer chart={report.workflows.sequence_diagram} title="Request & Data Flow Sequence Diagram" />
                </div>
              </div>
            )}

            {/* SECTION F: DATABASE & ER DIAGRAMS */}
            {activeSection === 'database' && (
              <div className="space-y-5">
                <div className="vercel-card p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
                      <Database className="w-4 h-4 text-slate-700 dark:text-workspace-secondary" />
                      <span>Entity-Relationship (ER) Diagram</span>
                    </h3>
                    <span className="text-xs rm-muted font-mono">
                      {report.database_er.tables_count} Tables &middot; {report.database_er.relationships_count} Relationships
                    </span>
                  </div>
                  <MermaidViewer chart={report.database_er.mermaid_er_diagram} title="Database Relational ER Diagram" defaultShowLegend={true} />
                </div>

                {report.database_er.entities.length > 0 && (
                  <div className="vercel-card p-6 space-y-4">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Database Data Dictionary</h3>
                    <div className="space-y-4">
                      {report.database_er.entities.map((ent: any) => (
                        <div key={ent.table_name} className="p-4 rounded-2xl bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900 dark:text-workspace-ink text-xs font-mono">{ent.table_name}</span>
                            <span className="text-[10px] rm-muted font-mono">class {ent.class_name}</span>
                          </div>
                          <div className="divide-y divide-slate-200 dark:divide-workspace-line pt-1">
                            {ent.columns.map((c: any) => (
                              <div key={c.name} className="py-1.5 flex items-center justify-between text-[11px] font-mono">
                                <span className="text-slate-700 dark:text-workspace-secondary">{c.name}</span>
                                <div className="space-x-1.5 text-[10px]">
                                  <span className="rm-muted">{c.data_type}</span>
                                  {c.primary_key && <span className="text-amber-600 font-bold">PK</span>}
                                  {c.foreign_key && <span className="text-slate-700 dark:text-workspace-secondary font-medium">FK → {c.foreign_key}</span>}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SECTION G: API CATALOG */}
            {activeSection === 'api' && (
              <div className="space-y-5">
                <div className="vercel-card p-6">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink mb-3">
                    Discovered API Endpoints ({report.api_catalog.total_endpoints})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="border-b border-slate-200 dark:border-workspace-line rm-muted font-sans font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Method</th>
                          <th className="py-2.5 px-3">Path</th>
                          <th className="py-2.5 px-3">Handler</th>
                          <th className="py-2.5 px-3">Location</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-workspace-line text-[11.5px]">
                        {report.api_catalog.endpoints.map((ep: any, i: number) => (
                          <tr key={i} className="hover:bg-slate-50 dark:hover:bg-workspace-raised transition">
                            <td className="py-2 px-3 font-bold text-slate-900 dark:text-workspace-ink">{ep.method}</td>
                            <td className="py-2 px-3 text-slate-800 dark:text-workspace-ink">{ep.path}</td>
                            <td className="py-2 px-3 rm-muted font-sans">{ep.handler_name}</td>
                            <td className="py-2 px-3 rm-muted">{ep.file_path}:{ep.start_line}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION H: CONFIGURATION */}
            {activeSection === 'configuration' && (
              <div className="space-y-5">
                <div className="vercel-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Configuration Distribution Diagram</h3>
                  <MermaidViewer chart={report.configuration.config_flow_diagram} title="Configuration Flow Diagram" />
                </div>

                <div className="vercel-card p-6">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink mb-3">
                    Audited Environment Settings ({report.configuration.total_settings})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="border-b border-slate-200 dark:border-workspace-line rm-muted font-sans font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Setting Key</th>
                          <th className="py-2.5 px-3">Source</th>
                          <th className="py-2.5 px-3">Default Value</th>
                          <th className="py-2.5 px-3">Secret Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-workspace-line text-[11.5px]">
                        {report.configuration.settings.map((s: any, i: number) => (
                          <tr key={i} className="hover:bg-slate-50 dark:hover:bg-workspace-raised transition">
                            <td className="py-2 px-3 text-slate-800 dark:text-workspace-ink">{s.key}</td>
                            <td className="py-2 px-3 rm-muted font-sans">{s.source}</td>
                            <td className="py-2 px-3 text-slate-600 dark:text-workspace-secondary">{s.default_value || '-'}</td>
                            <td className="py-2 px-3">
                              {s.is_secret ? (
                                <span className="text-amber-600 text-[10px] font-semibold">Secret (Sanitized)</span>
                              ) : (
                                <span className="rm-muted text-[10px]">Public</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION I: GIT TELEMETRY */}
            {activeSection === 'git' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="vercel-card p-6 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Contributor Activity Rankings</h3>
                    <div className="space-y-2.5">
                      {report.git_analytics.contributors.map((c: any, i: number) => (
                        <div key={i} className="flex items-center justify-between text-xs">
                          <span className="text-slate-800 dark:text-workspace-ink font-medium">{c.name}</span>
                          <span className="font-mono text-slate-900 dark:text-workspace-ink font-bold">{c.commit_count} commits</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="vercel-card p-6 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Frequent File Churn Hotspots</h3>
                    <div className="space-y-2.5">
                      {report.git_analytics.churn_hotspots.slice(0, 8).map((ch: any, i: number) => (
                        <div key={i} className="flex items-center justify-between text-xs font-mono">
                          <span className="text-slate-700 dark:text-workspace-secondary truncate max-w-[240px]">{ch.file_path}</span>
                          <span className="text-amber-600 font-bold">{ch.change_count} edits</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION L: ROADMAP */}
            {activeSection === 'roadmap' && (
              <div className="space-y-5">
                <div className="vercel-card p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Prioritized Technical Roadmap</h3>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-rose-600">Short-Term Priorities (Immediate)</span>
                      {report.roadmap.short_term_priorities.map((item: string, i: number) => (
                        <div key={i} className="text-xs text-slate-700 dark:text-workspace-secondary flex items-start space-x-2">
                          <span className="text-rose-600 mt-0.5">&bull;</span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-600">Medium-Term Goals</span>
                      {report.roadmap.medium_term_priorities.map((item: string, i: number) => (
                        <div key={i} className="text-xs text-slate-700 dark:text-workspace-secondary flex items-start space-x-2">
                          <span className="text-amber-600 mt-0.5">&bull;</span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-workspace-ink">Long-Term Strategic Objectives</span>
                      {report.roadmap.long_term_priorities.map((item: string, i: number) => (
                        <div key={i} className="text-xs text-slate-700 dark:text-workspace-secondary flex items-start space-x-2">
                          <span className="text-slate-900 dark:text-workspace-ink mt-0.5">&bull;</span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION M: LIMITATIONS */}
            {activeSection === 'limitations' && (
              <div className="space-y-5">
                <div className="vercel-card p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Analysis Coverage & Limitations Disclosure</h3>
                  <div className="space-y-3 text-xs">
                    <div>
                      <span className="font-bold text-emerald-700 dark:text-workspace-success uppercase tracking-wider text-[10px] block mb-1.5">
                        Directly Observed Artifacts
                      </span>
                      {report.limitations.observed_capabilities.map((item: string, i: number) => (
                        <div key={i} className="text-slate-700 dark:text-workspace-secondary flex items-center space-x-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2">
                      <span className="font-bold text-amber-700 dark:text-workspace-warning uppercase tracking-wider text-[10px] block mb-1.5">
                        Inferred Heuristics
                      </span>
                      {report.limitations.inferred_capabilities.map((item: string, i: number) => (
                        <div key={i} className="text-slate-700 dark:text-workspace-secondary flex items-center space-x-2">
                          <span className="text-amber-600 font-bold">&bull;</span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2">
                      <span className="font-bold rm-muted uppercase tracking-wider text-[10px] block mb-1.5">
                        Known Operational Limitations
                      </span>
                      {report.limitations.known_limitations.map((item: string, i: number) => (
                        <div key={i} className="rm-muted flex items-center space-x-2">
                          <span>&bull;</span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Reports;
