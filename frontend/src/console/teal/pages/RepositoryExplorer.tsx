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
  Box,
  Layers,
  Plus,
  Key,
  RotateCcw,
  Filter,
  X,
  Sparkles,
  ArrowLeft,
  ChevronRight,
  GitBranch
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { api } from '../services/api';
import { RepositoryItem, RepositorySummary, RepositoryFileItem } from '../types';
import { notifyRepoSync } from '../services/repoSync';

interface RepoExplorerProps {
  selectedRepoId: string;
  onSelectRepo: (id: string) => void;
}

const COLORS = ['#008C87', '#0284C7', '#10B981', '#6366F1', '#D97706', '#EC4899', '#64748B'];

// Typewriter hook for smooth AI streaming animation
function useTypewriter(text: string, speed = 12) {
  const [displayedText, setDisplayedText] = useState('');
  const [isDone, setIsDone] = useState(false);

  useEffect(() => {
    setDisplayedText('');
    setIsDone(false);
    if (!text) return;

    let index = 0;
    const interval = setInterval(() => {
      index += 2;
      if (index >= text.length) {
        setDisplayedText(text);
        setIsDone(true);
        clearInterval(interval);
      } else {
        setDisplayedText(text.slice(0, index));
      }
    }, speed);

    return () => clearInterval(interval);
  }, [text, speed]);

  return { displayedText, isDone, reset: () => setDisplayedText('') };
}

// Present repository metadata and persisted indexing inventory only.
function getAiDossierForRepo(repo: RepositoryItem | undefined, summary: RepositorySummary | null) {
  if (!repo) return { description: 'Select a repository to inspect its recorded metadata and indexed files.', stack: [], verdict: 'UNAVAILABLE', risk: 'NOT ASSESSED' };
  const languages = summary?.language_distribution ?? repo.language_distribution ?? {};
  return {
    description: repo.description?.trim() || 'No repository description is recorded.',
    stack: Object.entries(languages).map(([language, count]) => language + ' (' + count + ' files)'),
    verdict: repo.status.toUpperCase(),
    risk: 'NOT ASSESSED'
  };
}

export const RepositoryExplorer: React.FC<RepoExplorerProps> = ({ selectedRepoId, onSelectRepo }) => {
  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [summary, setSummary] = useState<RepositorySummary | null>(null);
  const [files, setFiles] = useState<RepositoryFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loading, setLoading] = useState(true);
  const [indexing, setIndexing] = useState(false);
  const [indexProgress, setIndexProgress] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'files' | 'languages' | 'errors'>('files');
  const [searchTerm, setSearchTerm] = useState('');
  const [fileLangFilter, setFileLangFilter] = useState<string>('ALL');
  const [fileTypeFilter, setFileTypeFilter] = useState<string>('ALL');
  const [fileStatusFilter, setFileStatusFilter] = useState<string>('ALL');
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  // View mode: 'catalog' shows all repos; 'detail' shows selected repo with animated description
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
  const [newName, setNewName] = useState('');
  const [newPath, setNewPath] = useState('');
  const [newSource, setNewSource] = useState<'local' | 'git_url' | 'github'>('git_url');
  const [newToken, setNewToken] = useState('');

  const [showRetryModal, setShowRetryModal] = useState(false);
  const [retryToken, setRetryToken] = useState('');

  const fetchRepositories = async () => {
    setLoading(true);
    try {
      const res = await api.repositories.list();
      const list = res.repositories || [];
      setRepos(list);
      const saved = localStorage.getItem('repomind_active_repo');
      const activeId = selectedRepoId || saved;
      if (activeId && list.some((r) => r.id === activeId)) {
        if (selectedRepoId !== activeId) {
          onSelectRepo(activeId);
        }
      }
    } catch {
      // Offline / error
    } finally {
      setLoading(false);
    }
  };

  const fetchSummary = async (repoId: string) => {
    if (!repoId) return;
    try {
      const sum = await api.repositories.summary(repoId);
      setSummary(sum);
    } catch {
      setSummary(null);
    }
  };

  const fetchFiles = async (repoId: string) => {
    if (!repoId) return;
    setLoadingFiles(true);
    try {
      const res = await api.repositories.files(repoId);
      setFiles(res.files || []);
    } catch {
      setFiles([]);
    } finally {
      setLoadingFiles(false);
    }
  };

  useEffect(() => {
    fetchRepositories();
  }, []);

  useEffect(() => {
    if (selectedRepoId) {
      fetchSummary(selectedRepoId);
      fetchFiles(selectedRepoId);
      setAiReplayKey((k) => k + 1);
    }
  }, [selectedRepoId]);

  const handleIndex = async () => {
    if (!selectedRepoId) return;
    setIndexing(true);
    setIndexProgress(10);
    try {
      await api.repositories.index(selectedRepoId);
      const interval = setInterval(async () => {
        setIndexProgress((prev) => {
          if (prev && prev < 90) return prev + 20;
          return prev;
        });
        const status = await api.repositories.status(selectedRepoId).catch(() => null);
        if (status?.status === 'indexed' || status?.status === 'index_failed') {
          clearInterval(interval);
          setIndexProgress(100);
          setTimeout(() => {
            setIndexing(false);
            setIndexProgress(null);
            fetchSummary(selectedRepoId);
            fetchRepositories();
            fetchFiles(selectedRepoId);
          }, 600);
        }
      }, 1000);
    } catch {
      setIndexing(false);
      setIndexProgress(null);
    }
  };

  const handleRetryWithToken = async () => {
    if (!selectedRepoId) return;
    setShowRetryModal(false);
    setIndexing(true);
    setIndexProgress(10);
    try {
      await api.repositories.retryIndex(selectedRepoId, {
        access_token: retryToken ? retryToken.trim() : undefined,
      });
      const interval = setInterval(async () => {
        setIndexProgress((prev) => {
          if (prev && prev < 90) return prev + 20;
          return prev;
        });
        const status = await api.repositories.status(selectedRepoId).catch(() => null);
        if (status?.status === 'indexed' || status?.status === 'index_failed') {
          clearInterval(interval);
          setIndexProgress(100);
          setTimeout(() => {
            setIndexing(false);
            setIndexProgress(null);
            fetchSummary(selectedRepoId);
            fetchRepositories();
            fetchFiles(selectedRepoId);
          }, 600);
        }
      }, 1000);
    } catch {
      setIndexing(false);
      setIndexProgress(null);
    }
  };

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
      console.error(err);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName || !newPath) return;
    try {
      const created = await api.repositories.create({
        name: newName,
        source: newSource === 'local' ? 'local' : 'git_url',
        path: newSource === 'local' ? newPath : undefined,
        url: newSource !== 'local' ? newPath : undefined,
        branch: 'main',
        access_token: newToken ? newToken.trim() : undefined,
      });
      setShowModal(false);
      setNewName('');
      setNewPath('');
      setNewToken('');
      await fetchRepositories();
      onSelectRepo(created.id);
      notifyRepoSync(created.id);
      setViewMode('detail');
      await api.repositories.index(created.id).catch(() => {});
    } catch (err: any) {
      alert(err.message || 'Creation failed');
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

  // AI Dossier computation for current repo
  const aiDossier = useMemo(() => {
    return getAiDossierForRepo(currentRepo, summary);
  }, [currentRepo, summary]);

  // Animated typewriter for AI description
  const { displayedText, isDone } = useTypewriter(
    viewMode === 'detail' && currentRepo ? `${aiDossier.description}##key:${aiReplayKey}`.split('##key:')[0] : '',
    10
  );

  return (
    <div className="p-6 sm:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* =========================================================================
          PAGE HEADER & VIEW TOGGLES (All Repositories vs Active Detail)
          ========================================================================= */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#008C87] mb-1">
            <span className="w-2 h-2 rounded-full bg-[#008C87]" />
            <span>CODEBASE INTELLIGENCE // REPOSITORIES</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#102033] tracking-tight flex items-center space-x-2.5">
            <FolderGit2 className="w-7 h-7 text-[#008C87]" />
            <span>Repository Explorer</span>
          </h1>
          <p className="text-sm text-[#526477] mt-1">
            Inspect source files, AST code symbols, language distributions, and automated architectural dossiers.
          </p>
        </div>

        {/* View Mode Switcher & Add Button */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center bg-white border border-[#E0E6ED] rounded-xl p-1 shadow-xs text-xs font-semibold">
            <button
              onClick={() => setViewMode('catalog')}
              className={`px-3.5 py-1.5 rounded-lg transition flex items-center space-x-1.5 cursor-pointer ${
                viewMode === 'catalog'
                  ? 'bg-[#E6F5F3] text-[#008C87] font-bold shadow-xs'
                  : 'text-[#526477] hover:text-[#102033]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#008C87]" />
              <span>All Repositories ({repos.length})</span>
            </button>
            {currentRepo && (
              <button
                onClick={() => setViewMode('detail')}
                className={`px-3.5 py-1.5 rounded-lg transition flex items-center space-x-1.5 cursor-pointer ${
                  viewMode === 'detail'
                    ? 'bg-[#E6F5F3] text-[#008C87] font-bold shadow-xs'
                    : 'text-[#526477] hover:text-[#102033]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#008C87]" />
                <span>{currentRepo.name} (AI Detail)</span>
              </button>
            )}
          </div>

          <button
            onClick={() => setShowModal(true)}
            className="btn-teal px-4 py-2 text-xs font-semibold rounded-xl flex items-center space-x-1.5 cursor-pointer"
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 repomind-card">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-[#E6F5F3] text-[#008C87] flex items-center justify-center shrink-0">
                <Box className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#102033]">
                  Quarantined Repositories Catalog
                </h3>
                <p className="text-xs text-[#526477]">
                  Select any repository below to synthesize its animated AI architectural dossier and inspect AST trees.
                </p>
              </div>
            </div>

            <div className="relative min-w-[240px]">
              <Search className="w-4 h-4 text-[#8491A3] absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Filter repositories..."
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl pl-9 pr-3 py-1.5 text-xs text-[#102033] focus:outline-none focus:border-[#008C87]"
              />
            </div>
          </div>

          {/* Grid of All Repositories */}
          {loading ? (
            <div className="py-20 text-center text-[#526477] text-xs font-mono flex items-center justify-center space-x-2">
              <RefreshCw className="w-4 h-4 animate-spin text-[#008C87]" />
              <span>Scanning repository database...</span>
            </div>
          ) : filteredCatalogRepos.length === 0 ? (
            <div className="py-20 text-center flex flex-col items-center justify-center space-y-3 border border-dashed border-[#CBD5E1] rounded-2xl bg-white p-8">
              <FolderGit2 className="w-10 h-10 text-[#94A3B8]" />
              <div className="text-[#102033] font-bold text-sm">No repositories found</div>
              <p className="text-xs text-[#526477] max-w-sm">
                Add a repository to begin automated AST tree indexing and neural architecture analysis.
              </p>
              <button
                onClick={() => setShowModal(true)}
                className="btn-teal px-4 py-2 text-xs font-semibold rounded-lg"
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
                    className={`repomind-card p-5 transition flex flex-col justify-between cursor-pointer group hover:border-[#008C87] hover:shadow-md ${
                      isSelected ? 'border-2 border-[#008C87] shadow-sm' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center space-x-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#E6F5F3] flex items-center justify-center text-[#008C87]">
                            <FolderGit2 className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="font-bold text-[#102033] text-sm group-hover:text-[#008C87] transition truncate max-w-[170px]">
                              {repo.name}
                            </h4>
                            <span className="text-[11px] font-mono text-[#526477] block">
                              {repo.source === 'git_url' ? 'Remote Git' : 'Local Workspace'}
                            </span>
                          </div>
                        </div>

                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold uppercase ${
                            repo.status === 'indexed'
                              ? 'bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0]'
                              : repo.status === 'indexing'
                              ? 'bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A] animate-pulse'
                              : 'bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]'
                          }`}
                        >
                          {repo.status}
                        </span>
                      </div>

                      {/* Origin Path */}
                      <div className="text-xs text-[#526477] font-mono truncate mt-3 bg-[#F5F7FA] p-2 rounded-lg border border-[#E0E6ED]">
                        {repo.path || repo.url || 'No path specified'}
                      </div>

                      {/* Hard Stats Grid */}
                      <div className="grid grid-cols-2 gap-2 mt-4 font-mono text-xs">
                        <div className="p-2.5 rounded-lg bg-[#F5F7FA] border border-[#E0E6ED]">
                          <span className="text-[10px] text-[#526477] uppercase font-bold block">Source Files</span>
                          <span className="font-bold text-[#102033] text-sm mt-0.5 block">{repo.file_count || 0}</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-[#F5F7FA] border border-[#E0E6ED]">
                          <span className="text-[10px] text-[#526477] uppercase font-bold block">AST Symbols</span>
                          <span className="font-bold text-[#008C87] text-sm mt-0.5 block">{repo.symbol_count || 0}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#E0E6ED] flex items-center justify-between text-xs text-[#526477]">
                      <span className="flex items-center space-x-1 font-mono text-[11px]">
                        <GitBranch className="w-3.5 h-3.5 text-[#008C87]" />
                        <span>{repo.branch || 'main'}</span>
                      </span>
                      <span className="text-[#008C87] font-semibold flex items-center space-x-1 group-hover:translate-x-0.5 transition-transform">
                        <span>Inspect</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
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
          <div className="repomind-card p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => setViewMode('catalog')}
                className="btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
                title="View All Repositories"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All Repositories</span>
              </button>

              <div className="h-4 w-px bg-[#E0E6ED]" />

              <label className="text-xs text-[#526477] font-semibold uppercase">Active Asset:</label>
              <select
                value={selectedRepoId}
                onChange={(e) => {
                  const id = e.target.value;
                  onSelectRepo(id);
                  localStorage.setItem('repomind_active_repo', id);
                  notifyRepoSync(id);
                }}
                className="bg-white border border-[#E0E6ED] text-[#102033] text-xs font-semibold rounded-xl px-3 py-1.5 focus:outline-none focus:border-[#008C87]"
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
                      ? 'bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0]'
                      : currentRepo.status === 'indexing'
                      ? 'bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A] animate-pulse'
                      : 'bg-[#F1F5F9] text-[#64748B]'
                  }`}
                >
                  {currentRepo.status}
                </span>
              )}
            </div>

            {currentRepo && (
              <div className="flex items-center space-x-2">
                <button
                  onClick={handleIndex}
                  disabled={indexing}
                  className="btn-teal px-3.5 py-1.5 text-xs font-semibold rounded-xl flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Play className={`w-3.5 h-3.5 ${indexing ? 'animate-spin' : ''}`} />
                  <span>{indexing ? 'Indexing Pipeline Running...' : 'Trigger Indexing'}</span>
                </button>

                {deleteConfirm ? (
                  <div className="flex items-center space-x-1">
                    <button
                      onClick={handleDelete}
                      className="px-2.5 py-1 text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white rounded font-mono"
                    >
                      Confirm Delete
                    </button>
                    <button
                      onClick={() => setDeleteConfirm(false)}
                      className="px-2 py-1 text-xs text-[#526477] hover:text-[#102033]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setDeleteConfirm(true)}
                    className="p-2 text-[#8491A3] hover:text-rose-600 transition rounded-lg hover:bg-rose-50"
                    title="Soft delete repository"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* AI REPOSITORY INTELLIGENCE DOSSIER */}
          {currentRepo && (
            <div className="repomind-card p-6 space-y-4 border-l-4 border-l-[#008C87]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E0E6ED]">
                <div className="flex items-center space-x-2.5">
                  <div className="p-2 rounded-xl bg-[#E6F5F3] text-[#008C87]">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#008C87] block">
                      AI REPOSITORY INTELLIGENCE DOSSIER
                    </span>
                    <h3 className="text-base font-bold text-[#102033] flex items-center space-x-2">
                      <span>{currentRepo.name}</span>
                      <span className="text-xs text-[#526477] font-normal">&bull; Architectural Synthesis</span>
                    </h3>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#E6F5F3] text-[#008C87] border border-[#008C87]/20">
                    VERDICT: {aiDossier.verdict}
                  </span>
                  <button
                    onClick={() => setAiReplayKey((k) => k + 1)}
                    className="p-1 text-[#8491A3] hover:text-[#008C87] rounded transition cursor-pointer"
                    title="Re-synthesize AI description animation"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Streaming Typewriter Text Content */}
              <div className="bg-[#F5F7FA] rounded-xl p-4 border border-[#E0E6ED] text-xs sm:text-sm leading-relaxed text-[#102033] min-h-[72px]">
                <p className="inline">{displayedText}</p>
                {!isDone && (
                  <span className="inline-block w-2 h-3.5 ml-1 bg-[#008C87] animate-pulse align-middle" />
                )}
              </div>

              {/* Detected Architecture Stack Tags */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] font-mono uppercase text-[#526477] tracking-wider font-semibold">
                  Detected Subsystem Stack:
                </span>
                {aiDossier.stack.map((tag, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-[#E6F5F3] text-[#008C87] border border-[#008C87]/20"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Hard Telemetry Summary Cards */}
          {currentRepo && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="repomind-card p-4">
                <span className="text-xs text-[#526477] font-semibold uppercase tracking-wider block">
                  Total Files
                </span>
                <div className="text-2xl font-bold text-[#102033] mt-1 font-mono">
                  {summary ? summary.file_count : currentRepo.file_count}
                </div>
              </div>
              <div className="repomind-card p-4">
                <span className="text-xs text-[#526477] font-semibold uppercase tracking-wider block">
                  AST Code Symbols
                </span>
                <div className="text-2xl font-bold text-[#008C87] mt-1 font-mono">
                  {summary ? summary.symbol_count : currentRepo.symbol_count}
                </div>
              </div>
              <div className="repomind-card p-4">
                <span className="text-xs text-[#526477] font-semibold uppercase tracking-wider block">
                  Test Files
                </span>
                <div className="text-2xl font-bold text-[#0284C7] mt-1 font-mono">
                  {summary?.test_file_count ?? 0}
                </div>
              </div>
              <div className="repomind-card p-4">
                <span className="text-xs text-[#526477] font-semibold uppercase tracking-wider block">
                  Parse Errors
                </span>
                <div
                  className={`text-2xl font-bold mt-1 font-mono ${
                    (summary?.parse_errors ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {summary?.parse_errors ?? 0}
                </div>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="border-b border-[#E0E6ED] flex items-center space-x-6 text-sm font-semibold">
            <button
              onClick={() => setActiveTab('files')}
              className={`pb-3 font-semibold flex items-center space-x-2 border-b-2 transition cursor-pointer ${
                activeTab === 'files'
                  ? 'border-[#008C87] text-[#008C87]'
                  : 'border-transparent text-[#526477] hover:text-[#102033]'
              }`}
            >
              <FileCode className="w-4 h-4 text-[#008C87]" />
              <span>File & Symbol Breakdown</span>
            </button>
            <button
              onClick={() => setActiveTab('languages')}
              className={`pb-3 font-semibold flex items-center space-x-2 border-b-2 transition cursor-pointer ${
                activeTab === 'languages'
                  ? 'border-[#008C87] text-[#008C87]'
                  : 'border-transparent text-[#526477] hover:text-[#102033]'
              }`}
            >
              <Layers className="w-4 h-4 text-[#008C87]" />
              <span>Language Distribution</span>
            </button>
            <button
              onClick={() => setActiveTab('errors')}
              className={`pb-3 font-semibold flex items-center space-x-2 border-b-2 transition cursor-pointer ${
                activeTab === 'errors'
                  ? 'border-[#008C87] text-[#008C87]'
                  : 'border-transparent text-[#526477] hover:text-[#102033]'
              }`}
            >
              <AlertCircle className="w-4 h-4 text-[#008C87]" />
              <span>Parse Errors & Indexing Logs</span>
            </button>
          </div>

          {/* Tab 1: Files Table */}
          {activeTab === 'files' && (
            <div className="space-y-4">
              {/* Filter Toolbar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3.5 repomind-card">
                <div className="flex flex-wrap items-center gap-3 flex-1">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="w-4 h-4 text-[#8491A3] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Search path, language, or type..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-lg pl-9 pr-3 py-1.5 text-xs text-[#102033] focus:outline-none focus:border-[#008C87]"
                    />
                  </div>

                  {/* Language Filter */}
                  <div className="flex items-center space-x-1.5 text-xs">
                    <Filter className="w-3.5 h-3.5 text-[#008C87]" />
                    <select
                      value={fileLangFilter}
                      onChange={(e) => setFileLangFilter(e.target.value)}
                      className="bg-[#F5F7FA] border border-[#E0E6ED] text-[#102033] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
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
                    className="bg-[#F5F7FA] border border-[#E0E6ED] text-[#102033] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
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
                    className="bg-[#F5F7FA] border border-[#E0E6ED] text-[#102033] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                  >
                    <option value="ALL">All Status</option>
                    <option value="indexed">Indexed Clean</option>
                    <option value="error">Parse Errors</option>
                  </select>

                  {/* Reset Button */}
                  {isFileFilterActive && (
                    <button
                      onClick={resetFileFilters}
                      className="flex items-center space-x-1 px-2.5 py-1.5 text-xs text-rose-600 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg transition cursor-pointer"
                      title="Clear all filters"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                <div className="text-xs text-[#526477] font-mono shrink-0">
                  Showing <strong className="text-[#008C87]">{filteredFiles.length}</strong> of{' '}
                  <strong className="text-[#102033]">{files.length}</strong> files
                </div>
              </div>

              {/* Table */}
              <div className="repomind-card overflow-hidden divide-y divide-[#E0E6ED]">
                <div className="p-3.5 bg-[#FAFCFE] grid grid-cols-12 text-xs font-mono font-bold text-[#526477] uppercase tracking-wider border-b border-[#E0E6ED]">
                  <div className="col-span-6">Component / File Path</div>
                  <div className="col-span-2">Language / Type</div>
                  <div className="col-span-2 text-right">Symbols / Lines</div>
                  <div className="col-span-2 text-right">Status</div>
                </div>

                {loadingFiles ? (
                  <div className="p-12 text-center text-[#526477] text-xs font-mono flex items-center justify-center space-x-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#008C87]" />
                    <span>Loading repository files from database...</span>
                  </div>
                ) : files.length === 0 ? (
                  <div className="p-12 text-center text-[#8491A3] text-xs font-mono space-y-2">
                    <div>No indexed files found for this repository.</div>
                    <div className="text-[#526477]">
                      Click &quot;Trigger Indexing&quot; above to discover files and extract AST symbols.
                    </div>
                  </div>
                ) : filteredFiles.length === 0 ? (
                  <div className="p-12 text-center text-[#8491A3] text-xs font-mono space-y-2">
                    <Box className="w-8 h-8 text-[#94A3B8] mx-auto" />
                    <div>No files matched your active filters.</div>
                    <button
                      onClick={resetFileFilters}
                      className="text-[#008C87] hover:underline text-xs cursor-pointer font-semibold"
                    >
                      Clear filters to show all {files.length} files
                    </button>
                  </div>
                ) : (
                  filteredFiles.map((file) => (
                    <div
                      key={file.id}
                      className="p-3.5 grid grid-cols-12 text-xs items-center hover:bg-[#F5F7FA] transition font-mono border-b border-[#E0E6ED]/60 last:border-b-0"
                    >
                      <div className="col-span-6 flex items-center space-x-2 text-[#102033]">
                        <FileCode className="w-3.5 h-3.5 text-[#008C87] shrink-0" />
                        <span className="truncate font-medium" title={file.path}>
                          {file.path}
                        </span>
                      </div>
                      <div className="col-span-2 text-[#526477] capitalize">
                        {file.language || file.file_type}
                      </div>
                      <div className="col-span-2 text-right text-[#008C87] font-semibold">
                        {file.symbol_count > 0 ? `${file.symbol_count} symbols` : `${file.line_count} lines`}
                      </div>
                      <div className="col-span-2 text-right">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                            file.parse_error
                              ? 'bg-rose-50 text-rose-600 border border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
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
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 repomind-card p-6">
              <div>
                <h3 className="text-base font-bold text-[#102033] mb-1">Language Breakdown</h3>
                <p className="text-xs text-[#526477] mb-6">Proportion of repository source files by language</p>

                {languageData.length === 0 ? (
                  <div className="py-12 text-[#8491A3] text-sm text-center font-mono">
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
                            backgroundColor: '#FFFFFF',
                            borderColor: '#E0E6ED',
                            borderRadius: '8px',
                            color: '#102033',
                            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                            fontSize: '12px',
                          }}
                        />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-bold text-[#102033]">Indexed Language Metrics</h4>
                <div className="space-y-3 font-mono">
                  {languageData.map((item, idx) => (
                    <div
                      key={item.name}
                      className="p-3 bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl flex items-center justify-between"
                    >
                      <div className="flex items-center space-x-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                        ></span>
                        <span className="text-xs font-semibold uppercase text-[#102033]">{item.name}</span>
                      </div>
                      <span className="text-xs text-[#008C87] font-bold">{item.value} files</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Parse Errors & Telemetry */}
          {activeTab === 'errors' && (
            <div className="repomind-card p-6 space-y-4">
              <h3 className="text-base font-bold text-[#102033]">Parser Diagnostics & Errors</h3>
              {currentRepo?.index_errors && currentRepo.index_errors.length > 0 ? (
                <div className="space-y-2">
                  {currentRepo.index_errors.map((err, i) => (
                    <div
                      key={i}
                      className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-mono"
                    >
                      {err}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center space-x-3 text-emerald-800 text-xs font-mono">
                  <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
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
      {showModal && (
        <div className="fixed inset-0 z-50 bg-[#0C2233]/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E0E6ED] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-extrabold text-[#102033] text-base">Register Repository Asset</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs text-[#526477] mb-1 font-semibold uppercase">Source Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewSource('local')}
                    className={`py-2 text-xs font-semibold rounded-lg border transition cursor-pointer ${
                      newSource === 'local'
                        ? 'bg-[#E6F5F3] border-[#008C87] text-[#008C87]'
                        : 'bg-white border-[#E0E6ED] text-[#526477]'
                    }`}
                  >
                    Local Filesystem
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewSource('git_url')}
                    className={`py-2 text-xs font-semibold rounded-lg border transition cursor-pointer ${
                      newSource === 'git_url'
                        ? 'bg-[#E6F5F3] border-[#008C87] text-[#008C87]'
                        : 'bg-white border-[#E0E6ED] text-[#526477]'
                    }`}
                  >
                    Git Remote URL
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#526477] mb-1 font-semibold uppercase">Repository Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. repomind"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-lg px-3 py-2 text-sm text-[#102033] focus:outline-none focus:border-[#008C87]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#526477] mb-1 font-semibold uppercase">
                  {newSource === 'local' ? 'Local Directory Absolute Path' : 'Git Repository URL'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={newSource === 'local' ? 'c:\\REPOMIND' : 'https://github.com/user/repo'}
                  value={newPath}
                  onChange={(e) => setNewPath(e.target.value)}
                  className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-lg px-3 py-2 text-sm text-[#102033] focus:outline-none focus:border-[#008C87]"
                />
              </div>

              {newSource !== 'local' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-[#526477] flex items-center space-x-1.5 font-semibold uppercase">
                      <Key className="w-3.5 h-3.5 text-[#008C87]" />
                      <span>Access Token (PAT)</span>
                    </label>
                    <span className="text-[10px] text-[#8491A3]">Optional for public</span>
                  </div>
                  <input
                    type="password"
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                    value={newToken}
                    onChange={(e) => setNewToken(e.target.value)}
                    className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-lg px-3 py-2 text-sm text-[#102033] focus:outline-none focus:border-[#008C87]"
                  />
                </div>
              )}

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-[#E0E6ED]">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 text-xs text-[#526477] hover:text-[#102033] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-teal px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Create & Index
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          RETRY WITH TOKEN MODAL
          ========================================================================= */}
      {showRetryModal && (
        <div className="fixed inset-0 z-50 bg-[#0C2233]/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E0E6ED] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center space-x-2 text-[#008C87]">
              <Key className="w-5 h-5" />
              <h3 className="font-extrabold text-[#102033] text-base">Retry Indexing with Token</h3>
            </div>
            <p className="text-xs text-[#526477]">
              Provide a GitHub Personal Access Token to authenticate and clone{' '}
              <span className="font-mono text-[#008C87] font-semibold">{currentRepo?.name}</span>.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRetryWithToken();
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#526477] mb-1 uppercase">
                  Personal Access Token (PAT)
                </label>
                <input
                  type="password"
                  required
                  placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  value={retryToken}
                  onChange={(e) => setRetryToken(e.target.value)}
                  className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-lg px-3 py-2 text-sm text-[#102033] focus:outline-none focus:border-[#008C87]"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-[#E0E6ED]">
                <button
                  type="button"
                  onClick={() => setShowRetryModal(false)}
                  className="px-3 py-1.5 text-xs text-[#526477] hover:text-[#102033] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-teal px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Authenticate & Re-index
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default RepositoryExplorer;
