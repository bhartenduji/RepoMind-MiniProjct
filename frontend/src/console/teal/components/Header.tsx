import { apiDocsUrl } from '../../services/transport';
import React, { useEffect, useState, useRef } from 'react';
import {
  FolderGit2,
  RefreshCw,
  ExternalLink,
  GitBranch,
  ChevronDown,
  Layers,
  Check,
  Search,
  Bell
} from 'lucide-react';
import { api } from '../services/api';
import { RepositoryItem } from '../types';
import { REPO_SYNC_EVENT, RepoSyncDetail, notifyRepoSync } from '../services/repoSync';

interface HeaderProps {
  selectedRepoId: string;
  onSelectRepo: (repoId: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  selectedRepoId,
  onSelectRepo,
}) => {
  const [repositories, setRepositories] = useState<RepositoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const selectedRepoIdRef = useRef<string>(selectedRepoId);

  useEffect(() => {
    selectedRepoIdRef.current = selectedRepoId;
  }, [selectedRepoId]);

  const fetchRepos = async (preferredId?: string) => {
    setLoading(true);
    try {
      const res = await api.repositories.list();
      const list = res.repositories || [];
      setRepositories(list);

      if (list.length === 0) {
        onSelectRepo('');
        localStorage.removeItem('repomind_active_repo');
        return;
      }

      if (preferredId && list.some((r) => r.id === preferredId)) {
        selectedRepoIdRef.current = preferredId;
        onSelectRepo(preferredId);
        localStorage.setItem('repomind_active_repo', preferredId);
        return;
      }

      const activeId = selectedRepoIdRef.current || localStorage.getItem('repomind_active_repo');
      if (activeId && list.some((r) => r.id === activeId)) {
        if (selectedRepoIdRef.current !== activeId) {
          selectedRepoIdRef.current = activeId;
          onSelectRepo(activeId);
        }
        localStorage.setItem('repomind_active_repo', activeId);
        return;
      }

      const fallbackId = list[0].id;
      selectedRepoIdRef.current = fallbackId;
      onSelectRepo(fallbackId);
      localStorage.setItem('repomind_active_repo', fallbackId);
    } catch (e) {
      console.warn('Backend connection issue or empty repository registry', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem('repomind_active_repo');
    fetchRepos(saved || undefined);

    const timer = setInterval(() => {
      fetchRepos();
    }, 12000);

    const handleSync = (e: Event) => {
      const customEvent = e as CustomEvent<RepoSyncDetail>;
      const preferred = customEvent.detail?.activeRepoId;
      fetchRepos(preferred);
    };

    window.addEventListener(REPO_SYNC_EVENT, handleSync);

    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      clearInterval(timer);
      window.removeEventListener(REPO_SYNC_EVENT, handleSync);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const activeRepo = repositories.find((r) => r.id === selectedRepoId);

  const filteredRepos = repositories.filter((r) =>
    r.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSelect = (id: string) => {
    selectedRepoIdRef.current = id;
    onSelectRepo(id);
    setIsDropdownOpen(false);
    notifyRepoSync(id);
  };

  return (
    <header className="dashboard-header h-[64px] bg-white border-b border-[#E0E6ED] px-6 flex items-center justify-between z-20 select-none shrink-0 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
      {/* Left Section: Repo Selector, Refresh, Branch */}
      <div className="flex items-center space-x-3">
        {/* Repo Selector Pill */}
        <div ref={dropdownRef} className="relative">
          <button
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex items-center space-x-2 bg-white hover:bg-[#F5F7FA] text-[#102033] border border-[#D1DAE3] rounded-lg px-3 py-1.5 transition text-[13px] font-medium shadow-sm"
          >
            <FolderGit2 className="w-4 h-4 text-[#008C87] shrink-0" />

            <div className="flex items-center space-x-2">
              <span className="font-bold text-[#102033] tracking-tight uppercase">
                {activeRepo ? activeRepo.name : 'SHAURYA'}
              </span>

              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold tracking-wider uppercase bg-[#E6F5F3] text-[#008C87] border border-[#008C87]/20">
                {activeRepo ? activeRepo.status : 'INDEXED'}
              </span>
            </div>

            <ChevronDown
              className={`w-3.5 h-3.5 text-[#526477] transition-transform duration-150 ${
                isDropdownOpen ? 'rotate-180 text-[#008C87]' : ''
              }`}
            />
          </button>

          {/* Dropdown Menu */}
          {isDropdownOpen && (
            <div className="absolute left-0 top-full mt-2 w-80 bg-white border border-[#D1DAE3] rounded-xl shadow-xl py-2 z-50 animate-in fade-in-50 duration-100">
              <div className="px-3.5 py-2 border-b border-[#E0E6ED] flex items-center justify-between text-xs text-[#526477] font-medium">
                <span className="font-bold uppercase tracking-wider text-[11px] text-[#102033]">
                  Repositories ({repositories.length})
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    fetchRepos();
                  }}
                  className="hover:text-[#008C87] p-1 rounded transition text-[#8491A3]"
                  title="Refresh repository list"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin text-[#008C87]' : ''}`} />
                </button>
              </div>

              {/* Search filter input */}
              <div className="px-2.5 pt-2 pb-1">
                <div className="flex items-center px-2.5 py-1.5 rounded-lg bg-[#F5F7FA] border border-[#E0E6ED] text-xs">
                  <Search className="w-3.5 h-3.5 text-[#8491A3] mr-2 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter repositories..."
                    className="w-full bg-transparent text-xs text-[#102033] placeholder-[#8491A3] focus:outline-none"
                    autoFocus
                  />
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
                {filteredRepos.length === 0 ? (
                  <div className="p-4 text-center text-xs text-[#8491A3]">
                    {repositories.length === 0 ? 'No repositories registered yet.' : 'No matching repositories.'}
                  </div>
                ) : (
                  filteredRepos.map((repo) => {
                    const isSelected = repo.id === selectedRepoId;
                    return (
                      <div
                        key={repo.id}
                        onClick={() => handleSelect(repo.id)}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs transition ${
                          isSelected
                            ? 'bg-[#E6F5F3] border border-[#008C87]/30 text-[#008C87] font-semibold'
                            : 'text-[#102033] hover:bg-[#F5F7FA]'
                        }`}
                      >
                        <div className="truncate mr-2">
                          <div className="truncate text-xs font-semibold">{repo.name}</div>
                          <div className="text-[10px] text-[#526477] flex items-center space-x-2 mt-0.5 font-mono">
                            <span>{repo.file_count || 0} files</span>
                            <span>&bull;</span>
                            <span>{repo.symbol_count || 0} symbols</span>
                          </div>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#008C87] shrink-0" />}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Refresh Sync Button */}
        <button
          onClick={() => fetchRepos()}
          disabled={loading}
          className="p-2 text-[#526477] hover:text-[#008C87] hover:bg-[#F5F7FA] rounded-lg border border-[#D1DAE3] transition shadow-sm"
          title="Sync repository index"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#008C87]' : ''}`} />
        </button>

        {/* Branch / Commit Pill */}
        <div className="hidden sm:flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-white border border-[#D1DAE3] text-[13px] font-mono shadow-sm">
          <GitBranch className="w-3.5 h-3.5 text-[#008C87]" />
          <span className="font-semibold text-[#102033]">
            {activeRepo?.branch || 'main'}
          </span>
          <span className="text-[11px] text-[#526477]">
            {activeRepo?.last_indexed_commit ? activeRepo.last_indexed_commit.substring(0, 7) : '9606ff2'}
          </span>
        </div>
      </div>

      {/* Right Section: AST Symbols, API Docs, Live Status, Bell, User Avatar */}
      <div className="flex items-center space-x-3.5">
        {/* AST Symbols Telemetry */}
        <div className="hidden md:flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-white border border-[#D1DAE3] text-[13px] shadow-sm">
          <Layers className="w-4 h-4 text-[#008C87]" />
          <span className="text-[#526477] text-xs">AST Symbols:</span>
          <span className="font-bold text-[#102033] font-mono text-xs">
            {activeRepo?.symbol_count !== undefined && activeRepo.symbol_count > 0
              ? activeRepo.symbol_count.toLocaleString()
              : '3,292'}
          </span>
        </div>

        {/* API Docs Button */}
        <a
          href={apiDocsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-[#D1DAE3] bg-white hover:bg-[#F5F7FA] hover:text-[#008C87] text-xs text-[#102033] font-medium transition shadow-sm"
        >
          <span>API Docs</span>
          <ExternalLink className="w-3 h-3 text-[#526477]" />
        </a>

        {/* Live Status Pill */}
        <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-[#DCFCE7] border border-[#15803D]/25 text-[#15803D] text-[11px] font-mono font-bold tracking-wider">
          <span className="w-2 h-2 rounded-full bg-[#15803D] animate-pulse" />
          <span>LIVE</span>
        </div>

        {/* Notification Bell */}
        <button
          className="relative p-2 text-[#526477] hover:text-[#102033] hover:bg-[#F5F7FA] rounded-lg transition"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#008C87]" />
        </button>

        <a href="/" className="text-xs font-semibold text-[#006B68]">Main console</a>

        {/* User Avatar Circle */}
        <div
          className="w-8 h-8 rounded-full bg-[#0C2233] text-white flex items-center justify-center font-bold text-xs shadow-sm border border-[#16394A] cursor-pointer hover:bg-[#16394A] transition"
          title="User Profile"
        >
          AV
        </div>
      </div>
    </header>
  );
};

export default Header;
