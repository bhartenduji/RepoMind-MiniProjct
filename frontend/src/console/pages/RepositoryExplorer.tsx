import { AddRepositoryDialog } from '../components/AddRepositoryDialog';
import { ViewportDialog } from '../components/ViewportDialog';
import React, { useEffect, useState, useMemo } from 'react';
import {
  FolderGit2,
  Play,
  Trash2,
  FileCode,
  FileText,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Search,
  Code,
  Box,
  Layers,
  FileCheck,
  ChevronRight,
  Plus,
  Key,
  Lock,
  ExternalLink,
  RotateCcw,
  Filter,
  X,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Cpu,
  Terminal,
  Activity,
  GitBranch,
  GitCommit,
  Network
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { api } from '../services/api';
import { RepositoryItem, RepositorySummary, RepositoryFileItem } from '../types';
import { notifyRepoSync } from '../services/repoSync';
import { Link, useLocation } from 'react-router-dom';
import { fetchJson } from '../services/transport';
import { loadAuth } from '../landing/SignIn';

interface RepoExplorerProps {
  selectedRepoId: string;
  onSelectRepo: (id: string) => void;
}

const COLORS = ['var(--plot-orange, #f59e0b)', 'var(--plot-cream, #38bdf8)', 'var(--plot-amber, #10b981)', 'var(--plot-earth, #a855f7)', 'var(--plot-peach, #fbbf24)', 'var(--plot-stone, #ec4899)', 'var(--plot-muted, #64748b)'];

export const RepositoryExplorer: React.FC<RepoExplorerProps> = ({ selectedRepoId, onSelectRepo }) => {
  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [repoAccess, setRepoAccess] = useState<Record<string, 'owner' | 'editor' | 'viewer'>>({});
  const [summary, setSummary] = useState<RepositorySummary | null>(null);
  const [files, setFiles] = useState<RepositoryFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loading, setLoading] = useState(true);
  const [indexing, setIndexing] = useState(false);
  const [indexJob, setIndexJob] = useState<{status: string; progress: number | null; error?: string | null} | null>(null);
  const location = useLocation();
  const [error, setError] = useState<string>(location.state?.indexingError || '');
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<'files' | 'languages' | 'errors'>('files');
  const [searchTerm, setSearchTerm] = useState(() =>
    typeof location.state?.architectureFilePath === 'string' ? location.state.architectureFilePath : ''
  );
  const [fileLangFilter, setFileLangFilter] = useState<string>('ALL');
  const [fileTypeFilter, setFileTypeFilter] = useState<string>('ALL');
  const [fileStatusFilter, setFileStatusFilter] = useState<string>('ALL');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [catalogDeleteId, setCatalogDeleteId] = useState<string | null>(null);

  const handleCatalogDelete = async (repoId: string) => {
    try {
      await api.repositories.delete(repoId);
      setCatalogDeleteId(null);
      const remaining = repos.filter((r) => r.id !== repoId);
      setRepos(remaining);
      if (selectedRepoId === repoId) {
        if (remaining.length > 0) {
          onSelectRepo(remaining[0].id);
          notifyRepoSync(remaining[0].id);
        } else {
          onSelectRepo('');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove repository.');
    }
  };

  // View mode: 'catalog' shows all repos like previous version; 'detail' shows selected repo with animated description
  const [viewMode, setViewMode] = useState<'catalog' | 'detail'>(() => {
    return selectedRepoId ? 'detail' : 'catalog';
  });

  // Catalog search
  const [catalogSearch, setCatalogSearch] = useState('');

  // AI Typewriter re-trigger key
  const [aiReplayKey, setAiReplayKey] = useState(0);

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    files.forEach((f) => {
      if (f.language) set.add(f.language);
    });
    return Array.from(set).sort();
  }, [files]);

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    files.forEach((f) => {
      if (f.file_type) set.add(f.file_type);
    });
    return Array.from(set).sort();
  }, [files]);

  const filteredFiles = useMemo(() => {
    return files.filter((file) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const p = file.path.toLowerCase();
        const l = (file.language || '').toLowerCase();
        const t = (file.file_type || '').toLowerCase();
        if (!p.includes(q) && !l.includes(q) && !t.includes(q)) return false;
      }
      if (fileLangFilter !== 'ALL') {
        if ((file.language || '').toLowerCase() !== fileLangFilter.toLowerCase()) return false;
      }
      if (fileTypeFilter !== 'ALL') {
        if ((file.file_type || '').toLowerCase() !== fileTypeFilter.toLowerCase()) return false;
      }
      if (fileStatusFilter !== 'ALL') {
        if (fileStatusFilter === 'error' && !file.parse_error) return false;
        if (fileStatusFilter === 'indexed' && file.parse_error) return false;
      }
      return true;
    });
  }, [files, searchTerm, fileLangFilter, fileTypeFilter, fileStatusFilter]);

  const isFileFilterActive =
    searchTerm.trim().length > 0 ||
    fileLangFilter !== 'ALL' ||
    fileTypeFilter !== 'ALL' ||
    fileStatusFilter !== 'ALL';

  const resetFileFilters = () => {
    setSearchTerm('');
    setFileLangFilter('ALL');
    setFileTypeFilter('ALL');
    setFileStatusFilter('ALL');
  };

  // Modals
  const [showModal, setShowModal] = useState(false);
  const [showRetryModal, setShowRetryModal] = useState(false);
  const [retryToken, setRetryToken] = useState('');

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const { repositories } = await api.repositories.list();
        if (!active) return;
        setRepos(repositories);
        const auth = await loadAuth();
        const permissions = auth.required
          ? await fetchJson<Record<string, 'owner' | 'editor' | 'viewer'>>('/teams/repositories/access')
          : Object.fromEntries(repositories.map(item => [item.id, 'owner' as const]));
        if (active) setRepoAccess(permissions);
        const repo = repositories.find(item => item.id === selectedRepoId);
        if (!repo) return;
        const running = repo.status === 'indexing';
        setIndexing(running);
        const indexStatus = await api.repositories.status(repo.id);
        if (!active) return;
        setIndexJob(indexStatus.latest_index_job ?? null);
        if (running) {
          timer = setTimeout(refresh, 1200);
        } else {
          const [sum, inventory] = await Promise.all([
            api.repositories.summary(repo.id), api.repositories.files(repo.id),
          ]);
          if (!active) return;
          setSummary(sum);
          setFiles(inventory.files);
        }
      } catch (cause) {
        if (active) {
          setIndexing(false);
          setError(cause instanceof Error ? cause.message : 'Could not refresh repository data.');
        }
      } finally {
        if (active) { setLoading(false); setLoadingFiles(false); }
      }
    }
    setLoadingFiles(Boolean(selectedRepoId));
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [selectedRepoId, refreshKey]);

  useEffect(() => {
    setSummary(null);
    setFiles([]);
    setIndexJob(null);
    setDeleteConfirm(false);
    resetFileFilters();
  }, [selectedRepoId]);

  async function startIndex(token?: string) {
    if (!selectedRepoId || indexing) return;
    setIndexing(true);
    setError('');
    try {
      if (token) await api.repositories.retryIndex(selectedRepoId, { access_token: token });
      else await api.repositories.index(selectedRepoId);
      setShowRetryModal(false);
      setRetryToken('');
      setRefreshKey(key => key + 1);
    } catch (cause) {
      setIndexing(false);
      setError(cause instanceof Error ? cause.message : 'Could not start indexing.');
      setShowRetryModal(false);
    }
  }

  const handleDelete = async () => {
    if (!selectedRepoId) return;
    try {
      await api.repositories.delete(selectedRepoId);
      setDeleteConfirm(false);
      const remaining = repos.filter((r) => r.id !== selectedRepoId);
      setRepos(remaining);
      if (remaining.length > 0) {
        onSelectRepo(remaining[0].id);
        notifyRepoSync(remaining[0].id);
      } else {
        onSelectRepo('');
        notifyRepoSync('');
        setSummary(null);
        setFiles([]);
        setViewMode('catalog');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove repository.');
    }
  };

  const currentRepo = repos.find((r) => r.id === selectedRepoId);

  // Format language chart data
  const languageData = summary?.language_distribution
    ? Object.entries(summary.language_distribution).map(([name, count]) => ({
        name,
        value: count,
      }))
    : currentRepo?.language_distribution
    ? Object.entries(currentRepo.language_distribution).map(([name, count]) => ({
        name,
        value: count,
      }))
    : [];

  // Filtered catalog list
  const filteredCatalogRepos = useMemo(() => {
    if (!catalogSearch.trim()) return repos;
    const q = catalogSearch.toLowerCase().trim();
    return repos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.path || '').toLowerCase().includes(q) ||
        (r.url || '').toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
    );
  }, [repos, catalogSearch]);

  return (
    <div className="p-6 sm:p-8 space-y-6 max-w-7xl mx-auto select-none">
      {error && <div role="alert" className="rm-card p-3">
        {error} <button className="btn-secondary" onClick={() => { setError(''); setRefreshKey(key => key + 1); }}>Refresh</button>
      </div>}
      {indexJob && selectedRepoId && (indexJob.status === 'running' || indexJob.status === 'pending') && <div className="rm-card p-3" role="status">
        <div className="flex justify-between gap-3 text-sm"><strong>Indexing repository</strong><span>{Math.round((indexJob.progress ?? 0) * 100)}%</span></div>
        <p className="rm-muted text-xs mt-1">{(indexJob.progress ?? 0) < 0.1 ? 'Preparing repository' : (indexJob.progress ?? 0) < 0.2 ? 'Fetching source' : (indexJob.progress ?? 0) < 0.9 ? 'Parsing files and symbols' : 'Building search and graph indexes'}</p>
        <progress className="w-full mt-2" value={indexJob.progress ?? 0} max={1} aria-label="Repository indexing progress" />
      </div>}
      {indexJob?.status === 'failed' && indexJob.error && <div className="rm-card p-3" role="alert">Indexing failed: {indexJob.error}</div>}
      {/* =========================================================================
          PAGE HEADER & VIEW TOGGLES (All Repositories vs Active Detail)
          ========================================================================= */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-[var(--line)]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[10px] font-mono font-bold uppercase tracking-[0.16em] rm-accent mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--teal)] animate-pulse" />
            <span>AI CODEBASE INTELLIGENCE // REPOSITORY EXPLORER</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black rm-ink uppercase tracking-tight flex items-center space-x-2.5">
            <FolderGit2 className="w-7 h-7 rm-accent" />
            <span>Repository Explorer</span>
          </h1>
          <p className="text-xs sm:text-sm rm-muted mt-1 font-sans">
            Inspect source files, AST code symbols, language distributions, and automated AI architectural dossiers.
          </p>
        </div>

        {/* View Mode Switcher & Add Button */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Switcher Buttons */}
          <div className="flex items-center rm-panel border border-[var(--line)] rounded-xl p-1 font-mono text-xs shadow-inner">
            <button
              onClick={() => setViewMode('catalog')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 ${
                viewMode === 'catalog'
                  ? 'bg-[#26201c] text-[#faf8f4] border border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line shadow-sm'
                  : 'rm-muted hover:rm-ink'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>All Repositories ({repos.length})</span>
            </button>
            {currentRepo && (
              <button
                onClick={() => setViewMode('detail')}
                className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 ${
                  viewMode === 'detail'
                    ? 'bg-[#26201c] text-[#faf8f4] border border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line shadow-sm'
                    : 'rm-muted hover:rm-ink'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{currentRepo.name} (Repository Details)</span>
              </button>
            )}
          </div>

          <button
            onClick={() => setShowModal(true)}
            className="btn-cyan !py-2 !px-4 text-xs font-mono font-bold tracking-wider uppercase cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Repository</span>
          </button>
        </div>
      </div>

      {/* =========================================================================
          MODE A: ALL REPOSITORIES CATALOG
          ========================================================================= */}
      {viewMode === 'catalog' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Search & Overview Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 glass-surface rounded-2xl border border-[var(--line)]">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl rm-panel border border-[var(--line)] rm-accent flex items-center justify-center">
                <Box className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold rm-ink font-mono uppercase tracking-wide">
                  Quarantined Repositories Catalog
                </h3>
                <p className="text-xs rm-muted">Choose a repository to inspect its indexed files, architecture graph, API endpoints, and database models.</p>
              </div>
            </div>

            <div className="relative min-w-[220px]">
              <Search className="w-4 h-4 rm-muted absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Filter repositories..."
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                className="w-full rm-panel border border-[var(--line)] rounded-xl pl-9 pr-3 py-1.5 text-xs rm-ink font-mono focus:outline-none focus:border-[var(--teal)]"
              />
            </div>
          </div>

          {/* Grid of All Repositories */}
          {loading ? (
            <div className="py-20 text-center font-mono rm-muted text-xs flex items-center justify-center space-x-2">
              <RefreshCw className="w-4 h-4 animate-spin rm-accent" />
              <span>Scanning repository database...</span>
            </div>
          ) : filteredCatalogRepos.length === 0 ? (
            <div className="py-20 text-center flex flex-col items-center justify-center space-y-3 font-mono border border-dashed border-[var(--line)] rounded-2xl rm-panel">
              <FolderGit2 className="w-10 h-10 rm-muted" />
              <div className="rm-muted font-bold text-sm">No repositories found</div>
              <p className="text-xs rm-muted max-w-sm">
                Add a repository to begin automated AST tree indexing and neural architecture analysis.
              </p>
              <button
                onClick={() => setShowModal(true)}
                className="btn-cyan px-4 py-2 text-xs font-bold uppercase"
              >
                Register First Repository
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredCatalogRepos.map((repo) => {
                const isSelected = repo.id === selectedRepoId;
                return (
                  <div
                    key={repo.id}
                    onClick={() => {
                      onSelectRepo(repo.id);
                      localStorage.setItem('repomind_active_repo', repo.id);
                      notifyRepoSync(repo.id);
                      setViewMode('detail');
                    }}
                    className={`p-5 rounded-2xl transition flex flex-col justify-between cursor-pointer relative group ${
                      isSelected
                        ? 'glass-surface border-2 border-[var(--teal)] shadow-[0_0_24px_rgba(6,182,212,0.22)]'
                        : 'glass-surface border border-[var(--line)] hover:border-[var(--teal)]/60'
                    }`}
                  >
                    {/* Top Header */}
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-8 h-8 rounded-lg rm-panel border border-[var(--line)] flex items-center justify-center rm-accent">
                            <FolderGit2 className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="font-bold rm-ink font-mono text-sm group-hover:rm-accent transition truncate max-w-[170px]">
                              {repo.name}
                            </h4>
                            <span className="text-[10px] font-mono rm-muted block">
                              {repo.is_demo ? 'Shared, read-only demo' : repo.source === 'git_url' ? 'Remote Git' : 'Local Workspace'}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`text-[9.5px] px-2 py-0.5 rounded font-mono font-bold uppercase ${
                            repo.status === 'indexed'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-workspace-success border border-emerald-500/30'
                              : repo.status === 'indexing'
                              ? 'bg-cyan-500/15 text-cyan-700 dark:text-workspace-accent border border-cyan-500/30 animate-pulse'
                              : 'bg-rose-500/15 text-rose-700 dark:text-workspace-error border border-rose-500/30'
                          }`}
                        >
                          {repo.status}
                        </span>
                      </div>

                      {/* Origin Path */}
                      <div className="text-xs rm-muted font-mono truncate mt-3 rm-panel p-2 rounded-lg border border-[var(--line)]">
                        {repo.path || repo.url || 'No path specified'}
                      </div>

                      {/* Hard Stats Grid */}
                      <div className="grid grid-cols-2 gap-2 mt-4 font-mono text-xs">
                        <div className="p-2 rounded-lg rm-panel border border-indigo-500/10">
                          <span className="text-[9.5px] rm-muted uppercase block">Source Files</span>
                          <span className="font-bold rm-ink mt-0.5 block">{repo.file_count || 0}</span>
                        </div>
                        <div className="p-2 rounded-lg rm-panel border border-indigo-500/10">
                          <span className="text-[9.5px] rm-muted uppercase block">AST Symbols</span>
                          <span className="font-bold rm-accent mt-0.5 block">
                            {(repo.symbol_count || 0).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* Revision commit tag */}
                      {repo.last_indexed_commit && (
                        <div className="mt-2.5 flex items-center space-x-1.5 text-[10px] font-mono rm-muted">
                          <GitCommit className="w-3 h-3 rm-accent dark:text-workspace-accent" />
                          <span>rev: {repo.last_indexed_commit.slice(0, 7)}</span>
                        </div>
                      )}
                    </div>

                    {/* Bottom Action Footer */}
                    <div className="pt-4 mt-4 border-t border-indigo-500/15 flex items-center justify-between">
                      <span className="text-[11px] font-mono rm-accent dark:text-workspace-accent font-bold flex items-center space-x-1 group-hover:translate-x-1 transition duration-200">
                        <span>Open Repository Details</span>
                        <ArrowRight className="w-3.5 h-3.5 rm-accent dark:text-workspace-accent" />
                      </span>

                      <div className="flex items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
                        {!repo.is_demo && repoAccess[repo.id] === 'owner' && (catalogDeleteId === repo.id ? (
                          <div className="flex items-center space-x-1">
                            <button
                              onClick={() => handleCatalogDelete(repo.id)}
                              className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-mono text-xs font-bold transition shadow-sm"
                              title="Erase the hosted checkout, index, saved analyses, and results. A local source folder is left untouched."
                            >
                              Erase data
                            </button>
                            <button
                              onClick={() => setCatalogDeleteId(null)}
                              className="px-1.5 py-1 rounded bg-slate-800 rm-muted hover:text-white font-mono text-xs transition"
                              title="Cancel"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                            <button
                              onClick={() => setCatalogDeleteId(repo.id)}
                              className="p-1.5 rounded-lg rm-panel hover:bg-rose-500/20 rm-muted hover:text-rose-400 border border-slate-800 transition"
                              title={`Delete repository "${repo.name}"`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                        ))}
                            <Link
                              to="/architecture"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectRepo(repo.id);
                                localStorage.setItem('repomind_active_repo', repo.id);
                                notifyRepoSync(repo.id);
                              }}
                              className="p-1.5 rounded-lg rm-panel hover:bg-indigo-500/20 rm-muted hover:text-indigo-600 dark:text-workspace-accent border border-slate-800 transition"
                              title="Open Architecture HUD"
                            >
                              <Layers className="w-3.5 h-3.5" />
                            </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          MODE B: SELECTED REPOSITORY DETAIL WITH ANIMATED AI DOSSIER
          ========================================================================= */}
      {viewMode === 'detail' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Quick Switcher & Action Bar */}
          <div className="glass-surface border border-[var(--line)] shadow-soft-sm hover:shadow-soft-md rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {/* Back to All Repos Button */}
              <button
                onClick={() => setViewMode('catalog')}
                className="px-3 py-1.5 rounded-xl rm-panel hover:bg-[var(--wash)] border border-[var(--line)] rm-accent font-mono text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer"
                title="View All Repositories"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Repositories</span>
              </button>

              <div className="h-4 w-px bg-[var(--line)]" />

              <label className="text-xs rm-muted font-mono font-semibold uppercase">Active Asset:</label>
              <select
                value={selectedRepoId}
                onChange={(e) => {
                  const id = e.target.value;
                  onSelectRepo(id);
                  localStorage.setItem('repomind_active_repo', id);
                  notifyRepoSync(id);
                }}
                className="rm-panel border border-[var(--line)] rm-ink text-xs font-mono font-bold rounded-xl px-3 py-1.5 focus:outline-none focus:border-[var(--teal)]"
              >
                {repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.source} - {r.status})
                  </option>
                ))}
              </select>

              {currentRepo && (
                <span
                  className={`text-[10px] px-2.5 py-0.5 rounded-full font-mono uppercase font-bold ${
                    currentRepo.status === 'indexed'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : currentRepo.status === 'indexing'
                      ? 'bg-indigo-500/20 rm-accent dark:text-workspace-accent border border-indigo-500/30 animate-pulse'
                      : 'bg-slate-800 rm-muted'
                  }`}
                >
                  {currentRepo.status}
                </span>
              )}
            </div>

            {currentRepo && (
              <div className="flex items-center space-x-2">
                {!currentRepo.is_demo && (repoAccess[currentRepo.id] === 'owner' || repoAccess[currentRepo.id] === 'editor') && <button
                  onClick={() => void startIndex()}
                  disabled={indexing}
                  className="btn-primary-primary px-3.5 py-1.5 text-xs font-mono font-bold rounded-xl uppercase flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Play className={`w-3.5 h-3.5 ${indexing ? 'animate-spin' : ''}`} />
                  <span>{indexing ? 'Indexing Pipeline Running...' : 'Trigger Indexing'}</span>
                </button>}

                {!currentRepo.is_demo && (repoAccess[currentRepo.id] === 'owner' || repoAccess[currentRepo.id] === 'editor') && currentRepo.status === 'index_failed' && currentRepo.source !== 'local' &&
                  <button className="btn-secondary" onClick={() => setShowRetryModal(true)}>Retry with token</button>}
                {!currentRepo.is_demo && repoAccess[currentRepo.id] === 'owner' && (deleteConfirm ? (
                  <div className="flex items-center space-x-1">
                    <span className="max-w-52 text-[10px] leading-tight rm-muted" title="Database snapshots may retain records until the 14-day backup retention period expires.">
                      Erases hosted copy, index, and saved results. Local folders stay.
                    </span>
                    <button
                      onClick={handleDelete}
                      className="px-2.5 py-1 text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white rounded font-mono"
                    >
                      Confirm Delete
                    </button>
                    <button
                      onClick={() => setDeleteConfirm(false)}
                      className="px-2 py-1 text-xs rm-muted hover:text-white font-mono"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setDeleteConfirm(true)}
                    className="p-2 rm-muted hover:text-rose-400 transition rounded-lg hover:bg-slate-800"
                    title="Remove repository and erase stored data"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Hard Telemetry Summary Cards */}
          {currentRepo && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="glass-surface border border-slate-200/80 dark:border-workspace-line shadow-soft-sm hover:shadow-soft-md rounded-xl p-4 border border-indigo-500/20">
                <span className="text-xs rm-muted font-mono font-bold uppercase tracking-wider block">
                  Total Files
                </span>
                <div className="text-2xl font-bold rm-ink mt-1 font-mono">
                  {summary ? summary.file_count : currentRepo.file_count}
                </div>
              </div>
              <div className="glass-surface border border-slate-200/80 dark:border-workspace-line shadow-soft-sm hover:shadow-soft-md rounded-xl p-4 border border-indigo-500/20">
                <span className="text-xs rm-muted font-mono font-bold uppercase tracking-wider block">
                  AST Code Symbols
                </span>
                <div className="text-2xl font-bold rm-accent dark:text-workspace-accent mt-1 font-mono">
                  {summary ? summary.symbol_count : currentRepo.symbol_count}
                </div>
              </div>
              <div className="glass-surface border border-slate-200/80 dark:border-workspace-line shadow-soft-sm hover:shadow-soft-md rounded-xl p-4 border border-indigo-500/20">
                <span className="text-xs rm-muted font-mono font-bold uppercase tracking-wider block">
                  Test Files
                </span>
                <div className="text-2xl font-bold rm-accent mt-1 font-mono">
                  {summary?.test_file_count ?? 0}
                </div>
              </div>
              <div className="glass-surface border border-slate-200/80 dark:border-workspace-line shadow-soft-sm hover:shadow-soft-md rounded-xl p-4 border border-indigo-500/20">
                <span className="text-xs rm-muted font-mono font-bold uppercase tracking-wider block">
                  Parse Errors
                </span>
                <div
                  className={`text-2xl font-bold mt-1 font-mono ${
                    (summary?.parse_errors ?? 0) > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {summary?.parse_errors ?? 0}
                </div>
              </div>
            </div>
          )}

          {summary && (
            <details className="glass-surface rounded-xl border border-slate-200/80 dark:border-workspace-line px-4 py-3 text-sm rm-muted">
              <summary className="cursor-pointer font-semibold rm-ink">What these counts include</summary>
              <p className="mt-3">Indexed revision: <code>{summary.last_indexed_commit || 'unavailable'}</code> · Status: {summary.index_status.replace(/_/g, ' ')} · Completed: {summary.indexed_at ? new Date(summary.indexed_at).toLocaleString() : 'unavailable'}</p>
              <p className="mt-1">Count definitions: <code>{summary.metric_version}</code>{summary.index_job_id ? <> · Index job: <code>{summary.index_job_id}</code></> : null}</p>
              <dl className="mt-3 grid gap-2 md:grid-cols-2">
                {(['file_count', 'symbol_count', 'test_file_count', 'parse_errors', 'module_count', 'language_distribution'] as const).map(key => {
                  const metric = summary.metric_definitions[key];
                  return metric ? <div key={key}><dt className="font-semibold rm-ink">{key.replace(/_/g, ' ')} <span className="font-normal rm-muted">({metric.unit})</span></dt><dd>{metric.definition}{metric.denominator ? ` Denominator: ${metric.denominator.replace(/_/g, ' ')}.` : ''}</dd></div> : null;
                })}
              </dl>
            </details>
          )}

          {/* Tabs */}
          <div className="border-b border-indigo-500/15 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-mono">
            <button
              onClick={() => setActiveTab('files')}
              className={`pb-3 font-bold flex items-center space-x-2 border-b-2 transition ${
                activeTab === 'files'
                  ? 'border-indigo-500 rm-accent dark:text-workspace-accent'
                  : 'border-transparent rm-muted hover:text-slate-200'
              }`}
            >
              <FileCode className="w-4 h-4 rm-accent dark:text-workspace-accent" />
              <span>File & Symbol Breakdown</span>
            </button>
            <button
              onClick={() => setActiveTab('languages')}
              className={`pb-3 font-bold flex items-center space-x-2 border-b-2 transition ${
                activeTab === 'languages'
                  ? 'border-indigo-500 rm-accent dark:text-workspace-accent'
                  : 'border-transparent rm-muted hover:text-slate-200'
              }`}
            >
              <Layers className="w-4 h-4 rm-accent dark:text-workspace-accent" />
              <span>Language Distribution</span>
            </button>
            <button
              onClick={() => setActiveTab('errors')}
              className={`pb-3 font-bold flex items-center space-x-2 border-b-2 transition ${
                activeTab === 'errors'
                  ? 'border-indigo-500 rm-accent dark:text-workspace-accent'
                  : 'border-transparent rm-muted hover:text-slate-200'
              }`}
            >
              <AlertCircle className="w-4 h-4 rm-accent dark:text-workspace-accent" />
              <span>Parse Errors & Indexing Logs</span>
            </button>
          </div>

          {/* Tab 1: Files Table */}
          {activeTab === 'files' && (
            <div className="space-y-4">
              {/* Filter Toolbar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 glass-surface border border-slate-200/80 dark:border-workspace-line shadow-soft-sm hover:shadow-soft-md rounded-xl border border-indigo-500/20">
                <div className="flex flex-wrap items-center gap-3 flex-1 font-mono">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="w-4 h-4 rm-muted absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search path, language, or type..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full rm-panel border border-indigo-500/20 rounded-lg pl-9 pr-3 py-1.5 text-xs rm-ink font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* Language Filter */}
                  <div className="flex items-center space-x-1.5 text-xs">
                    <Filter className="w-3.5 h-3.5 rm-accent dark:text-workspace-accent" />
                    <select
                      value={fileLangFilter}
                      onChange={(e) => setFileLangFilter(e.target.value)}
                      className="rm-panel border border-indigo-500/20 rm-ink rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                    >
                      <option value="ALL">All Languages</option>
                      {availableLanguages.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* File Type Filter */}
                  <select
                    value={fileTypeFilter}
                    onChange={(e) => setFileTypeFilter(e.target.value)}
                    className="rm-panel border border-indigo-500/20 rm-ink rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                  >
                    <option value="ALL">All Types</option>
                    {availableTypes.map((type) => (
                      <option key={type} value={type}>
                        {type.toUpperCase()}
                      </option>
                    ))}
                  </select>

                  {/* Status Filter */}
                  <select
                    value={fileStatusFilter}
                    onChange={(e) => setFileStatusFilter(e.target.value)}
                    className="rm-panel border border-indigo-500/20 rm-ink rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                  >
                    <option value="ALL">All Status</option>
                    <option value="indexed">Indexed Clean</option>
                    <option value="error">Parse Errors</option>
                  </select>

                  {/* Reset Button */}
                  {isFileFilterActive && (
                    <button
                      onClick={resetFileFilters}
                      className="flex items-center space-x-1 px-2.5 py-1.5 text-xs text-rose-300 bg-rose-950/40 border border-rose-800/50 hover:bg-rose-900/50 rounded-lg transition"
                      title="Clear all filters"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                <div className="text-xs rm-muted font-mono shrink-0">
                  Showing <strong className="rm-accent dark:text-workspace-accent">{filteredFiles.length}</strong> of{' '}
                  <strong className="rm-ink">{files.length}</strong> files
                </div>
              </div>

              {/* Table */}
              <div className="glass-surface border border-slate-200/80 dark:border-workspace-line shadow-soft-sm hover:shadow-soft-md rounded-2xl overflow-hidden divide-y divide-amber-500/10 border border-indigo-500/20">
                <div className="p-4 rm-panel grid grid-cols-12 text-xs font-mono font-bold rm-accent dark:text-workspace-accent uppercase tracking-wider">
                  <div className="col-span-6">Component / File Path</div>
                  <div className="col-span-2">Language / Type</div>
                  <div className="col-span-2 text-right">Symbols / Lines</div>
                  <div className="col-span-2 text-right">Status</div>
                </div>

                {loadingFiles ? (
                  <div className="p-12 text-center rm-muted text-xs font-mono flex items-center justify-center space-x-2">
                    <RefreshCw className="w-4 h-4 animate-spin rm-accent dark:text-workspace-accent" />
                    <span>Loading repository files from database...</span>
                  </div>
                ) : files.length === 0 ? (
                  <div className="p-12 text-center rm-muted text-xs font-mono space-y-2">
                    <div>No indexed files found for this repository.</div>
                    <div className="rm-muted">
                      Click &quot;Trigger Indexing&quot; above to discover files and extract AST symbols.
                    </div>
                  </div>
                ) : filteredFiles.length === 0 ? (
                  <div className="p-12 text-center rm-muted text-xs font-mono space-y-2">
                    <Box className="w-8 h-8 text-slate-700 mx-auto" />
                    <div>No files matched your active filters.</div>
                    <button
                      onClick={resetFileFilters}
                      className="rm-accent dark:text-workspace-accent hover:underline text-xs"
                    >
                      Clear filters to show all {files.length} files
                    </button>
                  </div>
                ) : (
                  filteredFiles.map((file) => (
                    <div
                      key={file.id}
                      className="p-3.5 grid grid-cols-12 text-xs items-center hover:bg-indigo-500/5 transition font-mono"
                    >
                      <div className="col-span-6 flex items-center space-x-2 rm-ink">
                        <FileCode className="w-3.5 h-3.5 rm-accent dark:text-workspace-accent shrink-0" />
                        <span className="truncate" title={file.path}>
                          {file.path}
                        </span>
                      </div>
                      <div className="col-span-2 rm-muted capitalize">
                        {file.language || file.file_type}
                      </div>
                      <div className="col-span-2 text-right rm-file-count">
                        {file.symbol_count > 0 ? `${file.symbol_count} symbols` : `${file.line_count} lines`}
                      </div>
                      <div className="col-span-2 text-right">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                            file.parse_error
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                              : 'rm-file-indexed'
                          }`}
                        >
                          {file.parse_error ? 'PARSE ERROR' : 'INDEXED'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Tab 2: Language Breakdown Chart */}
          {activeTab === 'languages' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 glass-surface border border-slate-200/80 dark:border-workspace-line shadow-soft-sm hover:shadow-soft-md rounded-2xl p-6 border border-indigo-500/20">
              <div>
                <h3 className="text-base font-bold rm-ink font-mono mb-1 uppercase">Language Breakdown</h3>
                <p className="text-xs rm-muted mb-6 font-sans">Proportion of repository source files by language</p>

                {languageData.length === 0 ? (
                  <div className="py-12 rm-muted text-sm text-center font-mono">
                    No language data available. Run indexing to analyze languages.
                  </div>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={languageData}
                          cx="50%"
                          cy="50%"
                          innerRadius={60}
                          outerRadius={90}
                          paddingAngle={4}
                          dataKey="value"
                        >
                          {languageData.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--solid)',
                            borderColor: 'var(--line)',
                            borderRadius: '10px',
                            color: 'var(--ink)',
                            fontFamily: 'monospace',
                            fontSize: '11px',
                          }}
                        />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-bold rm-ink font-mono uppercase">Indexed Language Metrics</h4>
                <div className="space-y-3 font-mono">
                  {languageData.map((item, idx) => (
                    <div
                      key={item.name}
                      className="p-3 rm-panel border border-indigo-500/15 rounded-xl flex items-center justify-between"
                    >
                      <div className="flex items-center space-x-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                        ></span>
                        <span className="text-xs font-semibold uppercase rm-ink">{item.name}</span>
                      </div>
                      <span className="text-xs rm-accent dark:text-workspace-accent font-bold">{item.value} files</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Parse Errors & Telemetry */}
          {activeTab === 'errors' && (
            <div className="glass-surface border border-slate-200/80 dark:border-workspace-line shadow-soft-sm hover:shadow-soft-md rounded-2xl p-6 space-y-4 border border-indigo-500/20 font-mono">
              <h3 className="text-base font-bold rm-ink uppercase">Parser Diagnostics & Errors</h3>
              {currentRepo?.index_errors && currentRepo.index_errors.length > 0 ? (
                <div className="space-y-2">
                  {currentRepo.index_errors.map((err, i) => (
                    <div
                      key={i}
                      className="p-3 bg-rose-950/40 border border-rose-800/50 rounded-xl text-rose-300 text-xs"
                    >
                      {err}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-emerald-950/20 border border-emerald-800/30 rounded-xl flex items-center space-x-3 text-emerald-400 text-xs">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>No parser errors recorded! AST extraction and symbol indexing succeeded cleanly.</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          ADD REPOSITORY MODAL
          ========================================================================= */}
      {showModal && <AddRepositoryDialog onClose={() => setShowModal(false)}
        onRegistered={(repo, indexingError) => {
          setShowModal(false);
          onSelectRepo(repo.id);
          notifyRepoSync(repo.id);
          setViewMode('detail');
          setError(indexingError || '');
          setRefreshKey(key => key + 1);
        }} />}

      {/* =========================================================================
          RETRY WITH TOKEN MODAL
          ========================================================================= */}
      {showRetryModal && (
        <ViewportDialog title="Retry indexing" onDismiss={() => setShowRetryModal(false)}>
          <div className="rm-card border border-[var(--line)] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 font-mono">
            <div className="flex items-center space-x-2 rm-accent">
              <Key className="w-5 h-5" />
              <h3 className="font-bold rm-ink text-base uppercase">Retry Indexing with Token</h3>
            </div>
            <p className="text-xs rm-muted font-sans">
              Provide a GitHub Personal Access Token to authenticate and clone{' '}
              <span className="font-mono rm-accent font-semibold">{currentRepo?.name}</span>.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void startIndex(retryToken.trim());
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold rm-muted mb-1 uppercase">
                  Personal Access Token (PAT)
                </label>
                <input
                  type="password"
                  required
                  placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  value={retryToken}
                  onChange={(e) => setRetryToken(e.target.value)}
                  className="w-full rm-panel border border-[var(--line)] rounded-lg px-3 py-2 text-sm rm-ink focus:outline-none focus:border-[var(--teal)]"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setShowRetryModal(false)}
                  className="px-3 py-1.5 text-xs rm-muted hover:rm-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-cyan px-4 py-2 text-xs font-bold uppercase cursor-pointer"
                >
                  Authenticate & Re-index
                </button>
              </div>
            </form>
          </div>
        </ViewportDialog>
      )}
    </div>
  );
};

export default RepositoryExplorer;
