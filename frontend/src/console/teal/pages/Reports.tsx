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

export const Reports: React.FC<{ selectedRepoId?: string }> = ({ selectedRepoId: propRepoId }) => {
  const [selectedRepoId, setSelectedRepoId] = useState<string>(() => {
    return propRepoId || localStorage.getItem('repomind_active_repo') || '';
  });
  const [report, setReport] = useState<ComprehensiveRepositoryReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<string>('executive');

  const fetchReport = async () => {
    const repoId = selectedRepoId || localStorage.getItem('repomind_active_repo');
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
    } catch (err) {
      console.error('Failed to export markdown:', err);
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
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* Header & Export Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]/80 ">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold tracking-tight text-[#102033] text-[#102033] flex items-center space-x-2">
              <FileText className="w-6 h-6 text-[#102033] text-[#102033]" />
              <span>Comprehensive Repository Technical Report</span>
            </h1>
            {report && (
              <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#F5F7FA] text-[#102033]  text-[#102033] border border-[#E0E6ED]  font-semibold">
                {report.repository_name}
              </span>
            )}
          </div>
          <p className="text-sm text-[#8491A3] text-[#8491A3] mt-1">
            Authoritative, evidence-backed architectural dossier, data dictionaries, ER schemas, and prioritized roadmap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchReport}
            disabled={loading}
            className="btn-secondary cursor-pointer !py-1.5 !px-3.5 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Regenerate Report</span>
          </button>

          <button
            onClick={handleExportMarkdown}
            disabled={!report || loading}
            className="btn-secondary cursor-pointer !py-1.5 !px-3 text-xs font-semibold"
            title="Download report in Markdown format"
          >
            <Download className="w-3.5 h-3.5 text-[#8491A3]" />
            <span>Markdown</span>
          </button>

          <button
            onClick={handleExportPdf}
            disabled={!report || loading || downloadingPdf}
            className="btn-secondary !py-1.5 !px-3 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5 text-[#8491A3]" />
            <span>{downloadingPdf ? 'Preparing PDF…' : 'Download PDF'}</span>
          </button>

          <button
            onClick={handleExportJSON}
            disabled={!report || loading}
            className="btn-secondary cursor-pointer !py-1.5 !px-3 text-xs font-semibold"
            title="Download report JSON payload"
          >
            <Download className="w-3.5 h-3.5 text-[#8491A3]" />
            <span>JSON</span>
          </button>

          <button
            onClick={handleOpenHTML}
            disabled={!report || loading}
            className="btn-teal !py-1.5 !px-3.5 text-xs font-semibold"
            title="Open printable HTML report"
          >
            <span>View Full HTML</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-32 text-center text-[#8491A3] text-xs">
          <div className="w-6 h-6 border-2 border-slate-900  border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <span>Synthesizing multi-tier repository intelligence and ER diagrams...</span>
        </div>
      ) : error ? (
        <div className="p-4 rounded-2xl bg-rose-50  border border-rose-200  text-rose-700  text-xs">
          {error}
        </div>
      ) : !report ? (
        <div className="py-24 text-center text-[#8491A3] text-xs flex flex-col items-center justify-center space-y-3">
          <FileText className="w-12 h-12 text-slate-300 " />
          <p className="text-[#8491A3]">No repository selected. Please select or register a repository in the header.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
          {/* Left Navigation Sidebar */}
          <div className="lg:col-span-1 space-y-1 repomind-card p-3 h-fit">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8491A3] px-2 block mb-2">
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
                      ? 'bg-[#008C87] text-white bg-[#008C87]  font-semibold shadow-xs'
                      : 'text-[#526477] text-[#8491A3] hover:text-[#102033]  hover:bg-[#F5F7FA] '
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
                  <div className="repomind-card p-4">
                    <span className="text-[10px] uppercase font-semibold text-[#8491A3] block">Overall Health</span>
                    <div className="text-2xl font-bold text-[#15803D] text-[#15803D] mt-1">
                      {report.executive_summary.overall_health_score == null ? 'Unavailable' : report.executive_summary.overall_health_score + '/100'}
                    </div>
                    <span className="text-[11px] text-[#8491A3] block">Composite index</span>
                  </div>

                  <div className="repomind-card p-4">
                    <span className="text-[10px] uppercase font-semibold text-[#8491A3] block">Source Files</span>
                    <div className="text-2xl font-bold text-[#102033] text-[#102033] mt-1">
                      {report.executive_summary.total_files}
                    </div>
                    <span className="text-[11px] text-[#8491A3] block">
                      {report.executive_summary.total_lines.toLocaleString()} lines
                    </span>
                  </div>

                  <div className="repomind-card p-4">
                    <span className="text-[10px] uppercase font-semibold text-[#8491A3] block">Code Symbols</span>
                    <div className="text-2xl font-bold text-[#102033] text-[#102033] mt-1">
                      {report.executive_summary.total_symbols.toLocaleString()}
                    </div>
                    <span className="text-[11px] text-[#8491A3] block">Classes & functions</span>
                  </div>

                  <div className="repomind-card p-4">
                    <span className="text-[10px] uppercase font-semibold text-[#8491A3] block">Git Commits</span>
                    <div className="text-2xl font-bold text-[#102033] text-[#102033] mt-1">
                      {report.executive_summary.total_commits}
                    </div>
                    <span className="text-[11px] text-[#8491A3] block">
                      {report.executive_summary.total_contributors} authors
                    </span>
                  </div>
                </div>

                <div className="repomind-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Project Overview</h3>
                  <p className="text-xs text-[#526477] text-[#526477] leading-relaxed">
                    {report.executive_summary.project_purpose}
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {report.executive_summary.technologies.map((t: string) => (
                      <span key={t} className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-[#F5F7FA]  text-[#526477] text-[#526477] border border-[#E0E6ED] ">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Key Findings */}
                <div className="repomind-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Key Audit Findings</h3>
                  <div className="space-y-2">
                    {report.executive_summary.key_findings_summary.map((f: string, i: number) => (
                      <div key={i} className="flex items-start space-x-2 text-xs text-[#526477] text-[#526477]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#008C87] bg-[#008C87] mt-1.5 shrink-0" />
                        <span>{f}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Strengths & Risks */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="repomind-card p-5 space-y-2.5">
                    <h4 className="text-xs font-bold text-emerald-700 text-[#15803D] flex items-center space-x-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                      <span>Architecture Strengths</span>
                    </h4>
                    <div className="space-y-1.5 text-xs text-[#526477] text-[#526477]">
                      {report.executive_summary.strengths.map((s: string, i: number) => (
                        <div key={i} className="flex items-start space-x-1.5">
                          <span className="text-[#15803D] font-bold">&bull;</span>
                          <span>{s}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="repomind-card p-5 space-y-2.5">
                    <h4 className="text-xs font-bold text-amber-700  flex items-center space-x-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <span>Risks & Remediation Areas</span>
                    </h4>
                    <div className="space-y-1.5 text-xs text-[#526477] text-[#526477]">
                      {report.executive_summary.risks.map((r: string, i: number) => (
                        <div key={i} className="flex items-start space-x-1.5">
                          <span className="text-amber-600 font-bold">&bull;</span>
                          <span>{r}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION B: INVENTORY */}
            {activeSection === 'inventory' && (
              <div className="space-y-5">
                <div className="repomind-card p-6 space-y-4">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Language Distribution</h3>
                  <div className="space-y-3">
                    {Object.entries(report.inventory.language_distribution).map(([lang, count]: [string, any]) => {
                      const num = typeof count === 'number' ? count : Number(count) || 0;
                      const pct = Math.round((num / Math.max(1, report.inventory.total_files)) * 100);
                      return (
                        <div key={lang} className="space-y-1">
                          <div className="flex justify-between text-xs font-mono">
                            <span className="text-[#102033] text-[#102033] font-semibold">{lang}</span>
                            <span className="text-[#8491A3]">{num} files ({pct}%)</span>
                          </div>
                          <div className="w-full bg-[#F5F7FA]  rounded-full h-2 overflow-hidden border border-[#E0E6ED] ">
                            <div className="bg-[#008C87] bg-[#008C87] h-2 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {report.inventory.dependencies.length > 0 && (
                  <div className="repomind-card p-6 space-y-3">
                    <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Declared External Dependencies</h3>
                    <div className="flex flex-wrap gap-2">
                      {report.inventory.dependencies.map((dep: string, idx: number) => (
                        <span key={idx} className="px-2.5 py-1 rounded-xl bg-[#F5F7FA]  border border-[#E0E6ED]  text-xs font-mono text-[#102033] text-[#102033]">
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
                <div className="repomind-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">System Architecture Overview Diagram</h3>
                  <MermaidViewer chart={report.architecture.system_architecture_diagram} title="System Architecture Overview" />
                </div>
              </div>
            )}

            {/* SECTION D: MODULES & COUPLING */}
            {activeSection === 'dependencies' && (
              <div className="space-y-5">
                <div className="repomind-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Package Boundaries & Dependency Flow</h3>
                  <MermaidViewer chart={report.module_dependencies.module_dependency_diagram} title="Package Boundaries & Dependency Flow" />
                </div>

                {report.module_dependencies.circular_dependencies.length > 0 ? (
                  <div className="bg-rose-50  border border-rose-200  rounded-2xl p-5 space-y-2">
                    <h4 className="text-xs font-bold text-rose-700 ">Detected Circular Dependencies</h4>
                    {report.module_dependencies.circular_dependencies.map((cycle: any, i: number) => (
                      <div key={i} className="text-xs font-mono text-[#102033] text-[#102033]">
                        {Array.isArray(cycle) ? cycle.join(' → ') : String(cycle)}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-emerald-50  border border-emerald-200  text-xs text-emerald-700  flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                    <span>No circular dependency cycles detected across modules.</span>
                  </div>
                )}
              </div>
            )}

            {/* SECTION E: WORKFLOWS & DATA FLOW */}
            {activeSection === 'workflows' && (
              <div className="space-y-5">
                <div className="repomind-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Request & Data Flow Sequence Diagram</h3>
                  <MermaidViewer chart={report.workflows.sequence_diagram} title="Request & Data Flow Sequence Diagram" />
                </div>
              </div>
            )}

            {/* SECTION F: DATABASE & ER DIAGRAMS */}
            {activeSection === 'database' && (
              <div className="space-y-5">
                <div className="repomind-card p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#102033] text-[#102033] flex items-center space-x-2">
                      <Database className="w-4 h-4 text-[#526477] text-[#526477]" />
                      <span>Entity-Relationship (ER) Diagram</span>
                    </h3>
                    <span className="text-xs text-[#8491A3] font-mono">
                      {report.database_er.tables_count} Tables &middot; {report.database_er.relationships_count} Relationships
                    </span>
                  </div>
                  <MermaidViewer chart={report.database_er.mermaid_er_diagram} title="Database Relational ER Diagram" defaultShowLegend={true} />
                </div>

                {report.database_er.entities.length > 0 && (
                  <div className="repomind-card p-6 space-y-4">
                    <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Database Data Dictionary</h3>
                    <div className="space-y-4">
                      {report.database_er.entities.map((ent: any) => (
                        <div key={ent.table_name} className="p-4 rounded-2xl bg-[#F5F7FA]  border border-[#E0E6ED]  space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#102033] text-[#102033] text-xs font-mono">{ent.table_name}</span>
                            <span className="text-[10px] text-[#8491A3] font-mono">class {ent.class_name}</span>
                          </div>
                          <div className="divide-y divide-slate-200  pt-1">
                            {ent.columns.map((c: any) => (
                              <div key={c.name} className="py-1.5 flex items-center justify-between text-[11px] font-mono">
                                <span className="text-[#526477] text-[#526477]">{c.name}</span>
                                <div className="space-x-1.5 text-[10px]">
                                  <span className="text-[#8491A3]">{c.data_type}</span>
                                  {c.primary_key && <span className="text-amber-600 font-bold">PK</span>}
                                  {c.foreign_key && <span className="text-[#526477] text-[#526477] font-medium">FK → {c.foreign_key}</span>}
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
                <div className="repomind-card p-6">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033] mb-3">
                    Discovered API Endpoints ({report.api_catalog.total_endpoints})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="border-b border-[#E0E6ED]  text-[#8491A3] font-sans font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Method</th>
                          <th className="py-2.5 px-3">Path</th>
                          <th className="py-2.5 px-3">Handler</th>
                          <th className="py-2.5 px-3">Location</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100  text-[11.5px]">
                        {report.api_catalog.endpoints.map((ep: any, i: number) => (
                          <tr key={i} className="hover:bg-[#F5F7FA]  transition">
                            <td className="py-2 px-3 font-bold text-[#102033] text-[#102033]">{ep.method}</td>
                            <td className="py-2 px-3 text-[#102033] text-[#102033]">{ep.path}</td>
                            <td className="py-2 px-3 text-[#8491A3] font-sans">{ep.handler_name}</td>
                            <td className="py-2 px-3 text-[#8491A3]">{ep.file_path}:{ep.start_line}</td>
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
                <div className="repomind-card p-6 space-y-3">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Configuration Distribution Diagram</h3>
                  <MermaidViewer chart={report.configuration.config_flow_diagram} title="Configuration Flow Diagram" />
                </div>

                <div className="repomind-card p-6">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033] mb-3">
                    Audited Environment Settings ({report.configuration.total_settings})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="border-b border-[#E0E6ED]  text-[#8491A3] font-sans font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Setting Key</th>
                          <th className="py-2.5 px-3">Source</th>
                          <th className="py-2.5 px-3">Default Value</th>
                          <th className="py-2.5 px-3">Secret Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100  text-[11.5px]">
                        {report.configuration.settings.map((s: any, i: number) => (
                          <tr key={i} className="hover:bg-[#F5F7FA]  transition">
                            <td className="py-2 px-3 text-[#102033] text-[#102033]">{s.key}</td>
                            <td className="py-2 px-3 text-[#8491A3] font-sans">{s.source}</td>
                            <td className="py-2 px-3 text-[#526477] text-[#8491A3]">{s.default_value || '-'}</td>
                            <td className="py-2 px-3">
                              {s.is_secret ? (
                                <span className="text-amber-600 text-[10px] font-semibold">Secret (Sanitized)</span>
                              ) : (
                                <span className="text-[#8491A3] text-[10px]">Public</span>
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
                  <div className="repomind-card p-6 space-y-3">
                    <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Contributor Activity Rankings</h3>
                    <div className="space-y-2.5">
                      {report.git_analytics.contributors.map((c: any, i: number) => (
                        <div key={i} className="flex items-center justify-between text-xs">
                          <span className="text-[#102033] text-[#102033] font-medium">{c.name}</span>
                          <span className="font-mono text-[#102033] text-[#102033] font-bold">{c.commit_count} commits</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="repomind-card p-6 space-y-3">
                    <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Frequent File Churn Hotspots</h3>
                    <div className="space-y-2.5">
                      {report.git_analytics.churn_hotspots.slice(0, 8).map((ch: any, i: number) => (
                        <div key={i} className="flex items-center justify-between text-xs font-mono">
                          <span className="text-[#526477] text-[#526477] truncate max-w-[240px]">{ch.file_path}</span>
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
                <div className="repomind-card p-6 space-y-4">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Prioritized Technical Roadmap</h3>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-rose-600">Short-Term Priorities (Immediate)</span>
                      {report.roadmap.short_term_priorities.map((item: string, i: number) => (
                        <div key={i} className="text-xs text-[#526477] text-[#526477] flex items-start space-x-2">
                          <span className="text-rose-600 mt-0.5">&bull;</span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-600">Medium-Term Goals</span>
                      {report.roadmap.medium_term_priorities.map((item: string, i: number) => (
                        <div key={i} className="text-xs text-[#526477] text-[#526477] flex items-start space-x-2">
                          <span className="text-amber-600 mt-0.5">&bull;</span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#102033] text-[#102033]">Long-Term Strategic Objectives</span>
                      {report.roadmap.long_term_priorities.map((item: string, i: number) => (
                        <div key={i} className="text-xs text-[#526477] text-[#526477] flex items-start space-x-2">
                          <span className="text-[#102033] text-[#102033] mt-0.5">&bull;</span>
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
                <div className="repomind-card p-6 space-y-4">
                  <h3 className="text-sm font-bold text-[#102033] text-[#102033]">Analysis Coverage & Limitations Disclosure</h3>
                  <div className="space-y-3 text-xs">
                    <div>
                      <span className="font-bold text-emerald-700 text-[#15803D] uppercase tracking-wider text-[10px] block mb-1.5">
                        Directly Observed Artifacts
                      </span>
                      {report.limitations.observed_capabilities.map((item: string, i: number) => (
                        <div key={i} className="text-[#526477] text-[#526477] flex items-center space-x-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2">
                      <span className="font-bold text-amber-700  uppercase tracking-wider text-[10px] block mb-1.5">
                        Inferred Heuristics
                      </span>
                      {report.limitations.inferred_capabilities.map((item: string, i: number) => (
                        <div key={i} className="text-[#526477] text-[#526477] flex items-center space-x-2">
                          <span className="text-amber-600 font-bold">&bull;</span>
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2">
                      <span className="font-bold text-[#8491A3] uppercase tracking-wider text-[10px] block mb-1.5">
                        Known Operational Limitations
                      </span>
                      {report.limitations.known_limitations.map((item: string, i: number) => (
                        <div key={i} className="text-[#8491A3] flex items-center space-x-2">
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


