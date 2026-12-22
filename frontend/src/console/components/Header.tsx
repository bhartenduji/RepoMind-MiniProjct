import { apiDocsUrl } from '../services/transport';
import React, { useEffect, useState, useRef } from 'react';
import {
  Search, Menu, Bell, UserRound, FolderGit2,
  RefreshCw,
  ExternalLink,
  GitBranch,
  ChevronDown,
  Layers,
  Check,
  Sun,
  Moon,
  LogOut,
  ShieldCheck
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { RepositoryItem } from '../types';
import { REPO_SYNC_EVENT, RepoSyncDetail, notifyRepoSync } from '../services/repoSync';
import type { AuthStatus } from '../landing/SignIn';
import { fetchJson } from '../services/transport';

interface HeaderProps {
  mobileNavOpen: boolean;
  onToggleNavigation: () => void;
  selectedRepoId: string;
  onSelectRepo: (repoId: string) => void;
  darkMode?: boolean;
  setDarkMode?: (val: boolean) => void;
  auth?: AuthStatus | null;
  onOpenAuth?: () => void;
  onSignOut?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  mobileNavOpen, onToggleNavigation,
  selectedRepoId,
  onSelectRepo,
  darkMode,
  setDarkMode,
  auth,
  onOpenAuth,
  onSignOut,
}) => {
  const [repositories, setRepositories] = useState<RepositoryItem[]>([]);
  const [connected,setConnected]=useState(false);
  const [alerts,setAlerts]=useState(false);
  const [loading, setLoading] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const selectedRepoIdRef = useRef<string>(selectedRepoId);
  const latestRequest = useRef(0);

  useEffect(() => {
    selectedRepoIdRef.current = selectedRepoId;
  }, [selectedRepoId]);

  const fetchRepos = async (preferredId?: string) => {
    const request = ++latestRequest.current;
    setLoading(true);
    try {
      const res = await api.repositories.list();
      if (request !== latestRequest.current) return;
      setConnected(true);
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
      if (request !== latestRequest.current) return;
      setConnected(false);
      console.warn('Backend connection issue or empty repository registry', e);
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem('repomind_active_repo');
    fetchRepos(saved || undefined);

    const timer = setInterval(() => {
      fetchRepos();
    }, 8000);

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
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      latestRequest.current++;
      clearInterval(timer);
      window.removeEventListener(REPO_SYNC_EVENT, handleSync);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const activeRepo = repositories.find((r) => r.id === selectedRepoId);

  const handleSelect = (id: string) => {
    selectedRepoIdRef.current = id;
    onSelectRepo(id);
    setIsDropdownOpen(false);
    notifyRepoSync(id);
  };

  return (
    <header className="rm-topbar flex items-center justify-between flex-nowrap gap-2 z-30 select-none sticky top-0 transition-colors duration-200">
      <div className="flex items-center space-x-2 min-w-0">
        <button className="workspace-nav-toggle" aria-label="Workspace navigation" aria-controls="workspace-navigation" aria-expanded={mobileNavOpen} onClick={onToggleNavigation}><Menu size={19}/></button>
        <Link to="/" className="toolbar-wordmark" aria-label="RepoMind overview"><GitBranch/><span>RepoMind</span></Link>
        {/* Active Repo Selector Dropdown */}
        <div ref={dropdownRef} className="relative">
          <button
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="rm-topbar-repo group" aria-expanded={isDropdownOpen} aria-label={activeRepo ? `Select repository, current: ${activeRepo.name}` : "Select Repository"}
          >
            <FolderGit2 className="w-3.5 h-3.5 text-emerald-400 dark:text-workspace-accent shrink-0" />
            <span className="font-semibold truncate max-w-[150px] sm:max-w-[220px]">
              {activeRepo ? activeRepo.name : 'Select Repository'}
            </span>

            {activeRepo && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full font-semibold bg-emerald-400/20 text-emerald-300 dark:bg-workspace-active dark:text-workspace-accent border border-emerald-400/30 dark:border-workspace-line">
                {activeRepo.status.toUpperCase()}
              </span>
            )}

            <ChevronDown
              className={`w-3.5 h-3.5 opacity-70 transition-transform duration-200 ${
                isDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Repository Selection Dropdown Menu */}
          {isDropdownOpen && (
            <div className="repo-selection-menu absolute top-full left-0 mt-2 w-80 bg-[#f7f5f0] dark:bg-workspace-surface border border-[#dcd5c8] dark:border-workspace-line rounded-2xl shadow-2xl z-50 overflow-hidden text-[#231f1c] dark:text-workspace-ink">
              <div className="p-2.5 border-b border-[#e5dfd4] dark:border-workspace-line bg-[#efeae0] dark:bg-workspace-raised flex items-center justify-between text-xs text-[#726960] dark:text-workspace-secondary">
                <span className="font-semibold uppercase tracking-wider text-[11px] text-[#231f1c] dark:text-workspace-accent">
                  Quarantined Repositories ({repositories.length})
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    fetchRepos();
                  }}
                  className="hover:text-[#2ea37c] dark:hover:text-workspace-accent p-1 rounded-md transition"
                  title="Refresh repository list"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto p-1.5 space-y-1">
                {repositories.length === 0 ? (
                  <div className="p-4 text-center text-xs opacity-70">
                    {loading ? "Loading repositories…" : connected ? "No repositories registered yet." : "Repository list unavailable."}
                  </div>
                ) : (
                  repositories.map((repo) => {
                    const isSelected = repo.id === selectedRepoId;
                    return (
                      <div
                        key={repo.id} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();handleSelect(repo.id)}}}
                        onClick={() => handleSelect(repo.id)}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl cursor-pointer text-xs transition ${
                          isSelected
                            ? 'bg-[#e5efe9] dark:bg-workspace-active border border-[#2ea37c]/40 dark:border-workspace-line font-semibold'
                            : 'hover:bg-[#ece7dd] dark:hover:bg-workspace-active'
                        }`}
                      >
                        <div className="truncate mr-2">
                          <div className="truncate text-xs font-semibold">{repo.name}</div>
                          <div className="text-[11px] opacity-70 flex items-center space-x-2 mt-0.5 font-mono">
                            <span>{repo.file_count || 0} files</span>
                            <span>&bull;</span>
                            <span>{repo.symbol_count || 0} symbols</span>
                          </div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-[#2ea37c] dark:text-workspace-accent shrink-0" />}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sync Trigger Button */}
        <button
          onClick={() => fetchRepos()}
          disabled={loading}
          className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-full border border-white/15 transition"
          title="Sync repository index"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>

        {/* Branch / Commit Pill */}
        {activeRepo && (
          <div className="hidden xl:flex items-center space-x-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-mono text-white/90 shrink-0">
            <GitBranch className="w-3 h-3 text-emerald-300 dark:text-workspace-accent" />
            <span className="font-semibold">{activeRepo.branch || '—'}</span>
            {activeRepo.last_indexed_commit && (
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-black/25 text-white/90 border border-white/15">
                {activeRepo.last_indexed_commit.substring(0, 7)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Center Recessed Command Search Bar (Matches both video headers) */}
      <button aria-label="Open command palette" className="dashboard-command-trigger shrink-0" onClick={() => window.dispatchEvent(new Event('rm-palette'))}>
        
        <Search size={14} />
        <span>Search commands, files, or insights.</span>
        <kbd>Ctrl K</kbd>
      </button>

      {/* Right Telemetry & Actions */}
      <div className="flex items-center space-x-2 shrink-0">
        {/* AST Symbols Telemetry */}
        {activeRepo && activeRepo.symbol_count !== undefined && (
          <div className="hidden 2xl:flex items-center space-x-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-mono text-white/90">
            <Layers className="w-3.5 h-3.5 text-emerald-300 dark:text-workspace-accent" />
            <span className="opacity-75">AST:</span>
            <span className="font-bold">
              {activeRepo.symbol_count.toLocaleString()}
            </span>
          </div>
        )}

        {/* API Docs Button */}
        <a
          href={apiDocsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="rm-topbar-pill hidden md:flex items-center space-x-1.5 px-3 py-1.5 text-xs font-mono font-semibold"
        >
          <span>API Docs</span>
          <ExternalLink className="w-3 h-3 opacity-70" />
        </a>

        {/* Theme Toggle in Header */}
        {setDarkMode && (
          <button
            onClick={() => setDarkMode(!darkMode)}
            className="rm-topbar-icon-btn rm-theme-orb"
            title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label="Toggle Light / Dark mode"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        )}

        {/* Sealed & Live Status Pill */}
        <div className="toolbar-connection flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-white/12 border border-white/20 text-white text-xs font-mono">
          <i data-connected={connected}/>
          <span className="font-bold tracking-wider uppercase text-[10px]">{connected?'Online':'Offline'}</span>
        </div>

        <div className="relative">
          <button className="rm-topbar-icon-btn" aria-label="Notifications" aria-expanded={alerts} onClick={()=>setAlerts(!alerts)}><Bell size={15}/></button>
          {alerts&&<div className="rm-alerts rm-card text-[#231f1c] dark:text-workspace-ink">{repositories.flatMap(r=>r.index_errors||[]).join(' · ')||(connected?'No indexing alerts.':'Indexing alerts unavailable.')}</div>}
        </div>
        <div className="relative" ref={accountRef}>
          <button
            type="button"
            className="rm-avatar cursor-pointer"
            aria-label={auth?.user ? `Account menu for ${auth.user.email}` : 'Sign in'}
            title={auth?.user ? auth.user.email : 'Sign in'}
            aria-expanded={auth?.user ? accountOpen : undefined}
            onClick={() => {
              if (auth?.user) {
                setAccountOpen(!accountOpen);
              } else {
                onOpenAuth?.();
              }
            }}
          >
            {auth?.user ? (
              <span className="text-[11px] font-bold">
                {(auth.user.name || auth.user.email).slice(0, 2).toUpperCase()}
              </span>
            ) : (
              <UserRound size={15} />
            )}
          </button>

          {accountOpen && auth?.user && (
            <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-[#dcd5c8] dark:border-workspace-line bg-[#f7f5f0] dark:bg-workspace-surface text-[#231f1c] dark:text-workspace-ink shadow-2xl p-3 space-y-2.5 z-50">
              <div className="pb-2 border-b border-[#e5dfd4] dark:border-workspace-line">
                <div className="font-bold text-xs truncate">
                  {auth.user.name || auth.user.email.split('@')[0]}
                </div>
                <div className="text-[11px] opacity-75 truncate">{auth.user.email}</div>
                <span className="mt-1.5 inline-block text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[#e6e0d4] dark:bg-workspace-active dark:text-workspace-accent font-semibold">
                  {auth.user.provider} auth
                </span>
              </div>

              <Link to="/access" onClick={() => setAccountOpen(false)}
                className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-[#ebe6dc] dark:hover:bg-workspace-active">
                <ShieldCheck size={14} />
                Workspace access
              </Link>

              <button
                type="button"
                onClick={() => {
                  setProfileName(auth.user?.name || '');
                  setProfileOpen(true);
                  setAccountOpen(false);
                }}
                className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-xl text-xs font-medium hover:bg-[#ebe6dc] dark:hover:bg-workspace-active transition text-left"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#2ea37c] dark:text-workspace-accent" />
                <span>Account Settings</span>
              </button>

              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center space-x-2 px-2.5 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-workspace-error hover:bg-rose-500/10 transition text-left"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out</span>
                </button>
              )}
            </div>
          )}
          {profileOpen && auth?.user && (
            <div className="absolute right-0 top-full mt-2 w-80 rounded-2xl border border-[#dcd5c8] dark:border-workspace-line bg-[#f7f5f0] dark:bg-workspace-surface text-[#231f1c] dark:text-workspace-ink shadow-2xl p-4 z-50">
              <div className="flex items-center justify-between mb-3"><strong>Account settings</strong><button type="button" onClick={() => setProfileOpen(false)} aria-label="Close account settings">×</button></div>
              <label className="block text-xs font-semibold mb-2">Display name<input className="w-full mt-1 rounded-lg border p-2 bg-transparent" value={profileName} onChange={e => setProfileName(e.target.value)} maxLength={120}/></label>
              <div className="text-xs opacity-75 mb-2">Verified email: {auth.user.email}</div>
              <div className="text-xs font-semibold mb-3">Role: <span className="uppercase tracking-wide">{auth.user.role || 'developer'}</span> <span className="opacity-60">(managed by Admin)</span></div>
              <button type="button" className="w-full rounded-lg bg-cyan-500 text-white py-2 font-semibold disabled:opacity-50" disabled={profileBusy || !profileName.trim()} onClick={async () => { setProfileBusy(true); try { await fetchJson('/auth/profile', {method:'PATCH', body:JSON.stringify({name: profileName.trim()})}); setProfileOpen(false); window.location.reload(); } finally { setProfileBusy(false); } }}>{profileBusy ? 'Saving…' : 'Save name'}</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
