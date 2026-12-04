import React, { useEffect, useState } from 'react';
import {
  FolderGit2,
  Cpu,
  ShieldCheck,
  Plus,
  RefreshCw,
  ArrowRight,
  ShieldAlert,
  Layers,
  Sparkles,
  Zap,
  Activity,
  GitBranch,
  GitFork,
  Github,
  Lock,
  Clock,
  BarChart3,
  Search,
  FlaskConical,
  Code2,
  CheckCircle2,
  AlertTriangle,
  ChevronDown
} from 'lucide-react';
import { api } from '../services/api';
import { RepositoryItem, CapabilitiesResponse, HealthResponse } from '../types';
import { Link, useNavigate } from 'react-router-dom';
import { SandboxCubeIllustration } from '../components/SandboxCubeIllustration';
import { useToast } from '../components/ToastProvider';
import './Overview.css';

interface OverviewProps {
  selectedRepoId?: string;
  onSelectRepo?: (id: string) => void;
}

const PIPELINE_STAGES = [
  { title: 'Index', subtitle: 'Repository', icon: FolderGit2 },
  { title: 'Analyze', subtitle: 'Architecture', icon: GitFork },
  { title: 'Detect', subtitle: 'Issues', icon: ShieldAlert },
  { title: 'Repair', subtitle: 'Generate patch', icon: Sparkles },
  { title: 'Verify', subtitle: 'Run tests', icon: CheckCircle2 },
];

function Pipeline({ repoId, indexingActive }: { repoId?: string; indexingActive: boolean }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Awaited<ReturnType<typeof api.repositories.status>>>();
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    setStatus(undefined);
    async function refresh() {
      if (!repoId) return;
      try {
        const data = await api.repositories.status(repoId);
        if (!active) return;
        setStatus(data);
        if (data.status === 'indexing' || data.workflow_status === 'running') timer = setTimeout(refresh, 1800);
      } catch { if (active) setStatus(undefined); }
    }
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [repoId, indexingActive]);
  const keys = ['index','architecture','bug','proposal','verification'];
  const routes = ['/repositories','/architecture','/bug-investigation','/workspace','/verification'];
  return (
  <div className="overview-pipeline">
    <div className="flex items-center justify-between w-full px-1">
      {PIPELINE_STAGES.map((stage, idx) => {
        const result = status?.repository_id === repoId ? status?.pipeline?.[keys[idx]] : null;
        const isActive = result === 'running' || result === 'indexing';
        const Icon = stage.icon;
        return (
          <React.Fragment key={stage.title}>
            {/* Stage Node */}
            <button type="button" title={stage.title + ' · ' + (result || 'No recorded result')}
              className="flex flex-col items-center text-center group cursor-pointer rounded focus-visible:outline-teal-700"
              onClick={() => navigate(routes[idx])}
            >
              <div
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center transition-colors duration-200 ${
                  isActive
                    ? 'bg-[#008C87] text-white border border-[#008C87]'
                    : 'bg-[#F0F5F8] text-[#526477] border border-[#D5E0EA] group-hover:border-[#008C87]/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
              </div>
              <span
                className={`text-[10px] sm:text-[11px] font-bold mt-1 transition-colors leading-tight ${
                  isActive ? 'text-[#008C87]' : 'text-[#102033]'
                }`}
              >
                {stage.title}
              </span>
              <span
                className={`text-[8px] sm:text-[9px] font-medium leading-none mt-0.5 ${
                  isActive ? 'text-[#008C87]/80' : 'text-[#8491A3]'
                }`}
              >
                {result ? stage.subtitle + ' · ' + result : stage.subtitle}
              </span>
            </button>

            {/* Connecting Line between stages */}
            {idx < PIPELINE_STAGES.length - 1 && (
              <div className="flex-1 mx-1.5 sm:mx-3 h-[2px] bg-[#E0E8F0] relative overflow-hidden rounded-full self-center -mt-3.5">
                <div
                  className={`absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-[#008C87] to-transparent ${
                    isActive ? 'animate-pipeline-pulse' : 'opacity-25'
                  }`}
                />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  </div>
  );
}

export const Overview: React.FC<OverviewProps> = ({ selectedRepoId, onSelectRepo }) => {
  const { addToast } = useToast();
  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [indexingActive, setIndexingActive] = useState(false);

  const [error, setError] = useState<string | null>(null);
  // Quick Register Modal state
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [repoName, setRepoName] = useState('');
  const [repoPath, setRepoPath] = useState('');
  const [repoToken, setRepoToken] = useState('');
  const [repoSource, setRepoSource] = useState<'local' | 'git_url'>('git_url');
  const [registering, setRegistering] = useState(false);
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [repoRes, capRes, healthRes] = await Promise.allSettled([
        api.repositories.list(),
        api.health.getCapabilities(),
        api.health.getHealth(),
      ]);

      if (repoRes.status === 'fulfilled') {
        setRepos(repoRes.value.repositories || []);
      }
      if (capRes.status === 'fulfilled') {
        setCapabilities(capRes.value);
      }
      if (healthRes.status === 'fulfilled') {
        setHealth(healthRes.value);
      }
    } catch (err: any) {
      setError(err.message || 'Error fetching system data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoName || !repoPath) return;

    setRegistering(true);
    setRegisterError(null);
    setRegisterSuccess(null);

    try {
      const newRepo = await api.repositories.create({
        name: repoName,
        source: repoSource,
        path: repoSource === 'local' ? repoPath : undefined,
        url: repoSource === 'git_url' ? repoPath : undefined,
        access_token: repoToken || undefined,
      });

      setRegisterSuccess('Repository registration submitted.');
      setRepoName('');
      setRepoPath('');
      setRepoToken('');
      await loadData();
      if (onSelectRepo) onSelectRepo(newRepo.id);
      setTimeout(() => setIsRegisterOpen(false), 1200);
    } catch (err: any) {
      setRegisterError(err.message || 'Failed to register repository');
    } finally {
      setRegistering(false);
    }
  };

  const handleTriggerIndex = async (repoId: string) => {
    if (!repoId) return;
    setIndexingActive(true);
    try {
      await api.repositories.index(repoId);
      await loadData();
      addToast({ type: 'info', title: 'Indexing queued', message: 'Open the repository to follow the indexing job.' });
    } catch (e: any) {
      console.warn('Indexing error:', e);
      addToast({
        type: 'error',
        title: 'Scan Warning',
        message: e?.message || 'Repository index encountered an error or backend is in offline mode.',
      });
    } finally {
      setIndexingActive(false);
    }
  };

  const totalIndexedCommits = repos.reduce((acc, r) => acc + (r.last_indexed_commit ? 1 : 0), 0);
  const totalSymbols = repos.reduce((acc, r) => acc + (r.symbol_count || 0), 0);
  const totalFiles = repos.reduce((acc, r) => acc + (r.file_count || 0), 0);
  const activeRepo = repos.find((r) => r.id === selectedRepoId) || repos[0];

  return (
    <div className="overview-dashboard p-4 sm:p-5 lg:p-5 space-y-3.5 max-w-[1440px] mx-auto bg-transparent">
      {/* =========================================================================
          HERO SECTION: 2 Column Layout (Left: Hero Value Prop + Cube; Right: Target Chamber)
          ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4 items-stretch">
        {/* Left Hero Card (~67% width) */}
        <div className="lg:col-span-8 hero-card-left p-5 sm:p-6 flex flex-col justify-between relative overflow-hidden">
          <div className="relative z-10 flex flex-col justify-between h-full">
            <div>
              {/* Top Tag Pill - Compact naturally aligned from top */}
              <div className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-[#E6F5F3] border border-[#008C87]/25 text-[#008C87] text-[11px] font-mono font-semibold tracking-wide mb-2">
                <span className="w-2 h-2 rounded-full bg-[#008C87] animate-pulse" />
                <span>CASEMATE // ZERO-DAY THREAT ENGINE &amp; CODEBASE SANDBOX</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                {/* Left text column */}
                <div className="md:col-span-7 space-y-2.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-[#008C87] font-black text-2xl sm:text-3xl lg:text-[34px] tracking-tight leading-none select-none">//</span>
                      <h1 className="text-2xl sm:text-3xl lg:text-[36px] font-black tracking-tight text-[#102033] leading-[1.05]">
                        RepoMind
                      </h1>
                    </div>
                    <h2 className="text-lg sm:text-xl lg:text-[21px] font-bold tracking-tight text-[#102033] leading-snug">
                      A Repository-Level
                    </h2>
                    <h3 className="text-base sm:text-lg lg:text-[19px] font-bold text-[#008C87] leading-snug">
                      Autonomous Software Engineering
                    </h3>
                    <h3 className="text-base sm:text-lg lg:text-[19px] font-bold text-[#008C87] leading-snug">
                      Intelligence Platform
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[#526477] font-medium tracking-tight pt-1">
                      Understand • Analyze • Repair • Verify — Your entire codebase, autonomously.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      onClick={() => setIsRegisterOpen(true)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#008C87] hover:bg-[#007873] text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      <span>Add Repository</span>
                    </button>

                    <Link
                      to="/architecture"
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#102033] border border-[#D1DAE3] hover:border-[#B8C7D6] text-xs font-semibold transition shadow-xs"
                    >
                      <span>Explore Architecture</span>
                      <ArrowRight className="w-4 h-4 text-[#008C87]" />
                    </Link>
                  </div>
                </div>

                {/* Right Illustration Column with 4 Floating Feature Cards and Center Glass Cube */}
                <div className="md:col-span-5 flex flex-col items-center justify-center md:items-end pr-0 relative">
                  <SandboxCubeIllustration size={320} isScanning={indexingActive} variant="hero" withFeatureCards={true} />
                </div>
              </div>
            </div>

            <Pipeline indexingActive={indexingActive} repoId={activeRepo?.id} />
          </div>
        </div>

        {/* Right Target Secured Card (~33% width) */}
        <div className="lg:col-span-4 hero-card-right p-5 flex flex-col justify-between">
          {/* Top Bar: Target: Secured & Chamber 01 */}
          <div className="flex items-center justify-between text-[11px] font-mono border-b border-[#E0E6ED] pb-2.5">
            <span className="flex items-center space-x-1.5 text-[#008C87] font-bold">
              <span className="w-2 h-2 rounded-full bg-[#15803D]" />
              <span>TARGET: {activeRepo?.status?.toUpperCase() || 'NO REPOSITORY'}</span>
            </span>
            <span className="text-[#526477] font-semibold tracking-wider">CHAMBER 01</span>
          </div>

          {/* Chamber Visualization Centerpiece (50% larger with 4 clean concentric radar rings & orbital dots) */}
          <div className="py-1 flex items-center justify-center">
            <SandboxCubeIllustration size={200} variant="chamber" />
          </div>

          {/* Chamber Telemetry Lines matching Image 1 & 2 */}
          <div className="space-y-2 pt-2.5 border-t border-[#E0E6ED] text-xs font-mono">
            <div className="flex items-center justify-between">
              <span className="text-[#526477] text-[11px] uppercase tracking-wider font-semibold">CONTAINMENT VERDICT:</span>
              <span className="flex items-center space-x-1 text-[#008C87] font-bold px-2 py-0.5 rounded-md bg-[#E6F5F3] border border-[#008C87]/20 text-[10px]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#008C87]" />
                <span>{activeRepo?.status?.toUpperCase() || 'NO STATUS'}</span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#526477] text-[11px]">Target Revision:</span>
              <span className="text-[#102033] font-semibold">
                HEAD [{activeRepo?.last_indexed_commit ? activeRepo.last_indexed_commit.substring(0, 8) : 'Unavailable'}]
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#526477] text-[11px]">Sandbox Quarantine:</span>
              <span className="text-[#15803D] font-bold">{health?.services.docker_sandbox || "Unavailable"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#526477] text-[11px]">AST:</span>
              <span className="text-[#008C87] font-semibold">{capabilities?.supported_languages?.join(", ") || "Unavailable"}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: 'Repositories', value: repos.length },
          { label: 'Indexed', value: repos.filter((repo) => repo.status === 'indexed').length },
          { label: 'Indexed files', value: totalFiles },
          { label: 'Indexed symbols', value: totalSymbols },
        ].map((metric) => (
          <div key={metric.label} className="metric-tile"><div className="flex items-center gap-3">
            <div className="metric-icon-circle bg-[#E6F5F3] text-[#008C87]"><Activity className="w-5 h-5 text-[#008C87]" /></div>
            <div><span className="text-[11px] font-sans font-medium text-[#526477] block">{metric.label}</span>
              <div className="text-xl font-bold text-[#102033] font-sans tracking-tight">{loading ? '—' : metric.value.toLocaleString()}</div>
              <span className="text-[11px] font-medium text-[#8491A3]">Current repository inventory</span>
            </div>
          </div></div>
        ))}
      </div>

      {/* =========================================================================
          QUICK ACTIONS BAR (Preserved Layout, Evenly Distributed Full Width)
          ========================================================================= */}
      <div className="quick-actions-bar">
        <div className="shrink-0 flex items-center gap-1.5 text-xs font-bold text-[#102033] pr-3 border-r border-[#E0E6ED]">
          <Zap className="w-4 h-4 text-[#008C87]" />
          <span>Quick Actions</span>
        </div>

        <div className="flex-1 grid grid-cols-2 md:grid-cols-4 gap-3">
          <button
            onClick={() => activeRepo && handleTriggerIndex(activeRepo.id)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#008C87] hover:bg-[#007873] text-white text-xs font-semibold shadow-xs transition cursor-pointer"
            title="Trigger full static analysis"
          >
            <Code2 className="w-4 h-4" />
            <span>Scan Repository</span>
          </button>

          <Link
            to="/architecture"
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#102033] border border-[#D1DAE3] hover:border-[#B8C7D6] text-xs font-semibold shadow-xs transition"
          >
            <GitFork className="w-4 h-4 text-[#008C87]" />
            <span>Explore Architecture</span>
          </Link>

          <Link
            to="/repositories"
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#102033] border border-[#D1DAE3] hover:border-[#B8C7D6] text-xs font-semibold shadow-xs transition"
          >
            <Search className="w-4 h-4 text-[#526477]" />
            <span>Analyze Dependencies</span>
          </Link>

          <Link
            to="/verification"
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#102033] border border-[#D1DAE3] hover:border-[#B8C7D6] text-xs font-semibold shadow-xs transition"
          >
            <FlaskConical className="w-4 h-4 text-[#526477]" />
            <span>Run in Sandbox</span>
          </Link>
        </div>
      </div>

      {/* =========================================================================
          BOTTOM SECTION: Recent Analyses (Left) & Analysis Trend (Right)
          ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
        {/* Left: Recent Analyses Table */}
        <div className="lg:col-span-6 bottom-panel">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED] mb-3">
            <div className="flex items-center space-x-2">
              <Clock className="w-4 h-4 text-[#008C87]" />
              <h3 className="font-bold text-sm text-[#102033]">Repositories</h3>
            </div>
            <Link to="/repositories" className="text-xs font-semibold text-[#008C87] hover:underline flex items-center gap-1">
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-[#EEF2F6]">
            {repos.slice(0, 3).map((repo) => (
              <div key={repo.id} className="py-2.5 flex items-center justify-between text-xs gap-3">
                <div className="flex items-center space-x-2.5 truncate"><Github className="w-4 h-4 text-[#102033] shrink-0" />
                  <span className="font-semibold text-[#102033] truncate">{repo.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E6F5F3] text-[#008C87] text-[10px] font-mono">{repo.branch || 'branch unavailable'}</span>
                </div><span className="text-[#526477] text-[11px] shrink-0">{repo.status}</span>
              </div>
            ))}
            {!repos.length && <p className="py-6 text-center text-xs text-[#8491A3]">No repositories are registered.</p>}
          </div>
        </div>

        <div className="lg:col-span-6 bottom-panel">
          <div className="flex items-center space-x-2 pb-3 border-b border-[#E0E6ED] mb-3"><BarChart3 className="w-4 h-4 text-[#008C87]" /><h3 className="font-bold text-sm text-[#102033]">Analysis Trend</h3></div>
          <div className="min-h-36 flex items-center justify-center text-center text-xs text-[#526477]">No historical health or analysis trend records are available yet.</div>
        </div>
      </div>

      {/* =========================================================================
          REGISTER REPOSITORY MODAL (Styled in Clean Light Theme)
          ========================================================================= */}
      {isRegisterOpen && (
        <div className="fixed inset-0 bg-[#0C2233]/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-[#D1DAE3] rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5 animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 rounded-lg bg-[#E6F5F3] border border-[#008C87]/30 flex items-center justify-center">
                  <Lock className="w-4 h-4 text-[#008C87]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#102033]">Add Repository</h3>
                  <p className="text-xs text-[#526477]">Register a local checkout or Git remote for indexing</p>
                </div>
              </div>
              <button
                onClick={() => setIsRegisterOpen(false)}
                className="text-[#8491A3] hover:text-[#102033] text-xs font-mono p-1 rounded"
              >
                ESC
              </button>
            </div>

            {registerSuccess && (
              <div className="p-3 rounded-lg bg-[#DCFCE7] border border-[#15803D]/30 text-[#15803D] text-xs font-mono font-medium">
                {registerSuccess}
              </div>
            )}
            {registerError && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#DC2626]/30 text-[#DC2626] text-xs font-mono">
                {registerError}
              </div>
            )}

            <form onSubmit={handleRegister} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="text-[#102033] font-semibold block">Repository Target Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. fastapi-realworld"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  className="repomind-input"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#102033] font-semibold block">Source Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRepoSource('git_url')}
                    className={`py-2 px-3 rounded-lg border text-center transition font-medium ${
                      repoSource === 'git_url'
                        ? 'bg-[#E6F5F3] border-[#008C87] text-[#008C87] font-bold'
                        : 'bg-white border-[#D1DAE3] text-[#526477] hover:bg-[#F5F7FA]'
                    }`}
                  >
                    Git Remote URL
                  </button>
                  <button
                    type="button"
                    onClick={() => setRepoSource('local')}
                    className={`py-2 px-3 rounded-lg border text-center transition font-medium ${
                      repoSource === 'local'
                        ? 'bg-[#E6F5F3] border-[#008C87] text-[#008C87] font-bold'
                        : 'bg-white border-[#D1DAE3] text-[#526477] hover:bg-[#F5F7FA]'
                    }`}
                  >
                    Local Filesystem
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[#102033] font-semibold block">
                  {repoSource === 'git_url' ? 'Git HTTPS / SSH URL' : 'Local Directory Path'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    repoSource === 'git_url'
                      ? 'https://github.com/encode/starlette.git'
                      : 'C:\\projects\\my-service'
                  }
                  value={repoPath}
                  onChange={(e) => setRepoPath(e.target.value)}
                  className="repomind-input font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#102033] font-semibold block">Access Token (Optional)</label>
                <input
                  type="password"
                  placeholder="ghp_xxxxxxxxxxxx"
                  value={repoToken}
                  onChange={(e) => setRepoToken(e.target.value)}
                  className="repomind-input"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-[#E0E6ED]">
                <button
                  type="button"
                  onClick={() => setIsRegisterOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={registering}
                  className="btn-teal"
                >
                  {registering ? 'Registering...' : 'Register Repository'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Overview;
