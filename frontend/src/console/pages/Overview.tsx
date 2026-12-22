import { AddRepositoryDialog } from '../components/AddRepositoryDialog';
import { AdminControls } from '../components/AdminControls';
import { WorkspaceControls } from '../components/WorkspaceControls';
import {AreaChart, Area, XAxis, YAxis, Tooltip as ChartTooltip, ResponsiveContainer} from 'recharts';
import {GlassCard, StatCard, Skeleton, ProgressPill, EmptyState, PillButton, Toast} from '../components/Primitives';
import React, { useEffect, useState } from 'react';
import {
  FolderGit2,
  GitCommit,
  Code2,
  Cpu,
  ShieldCheck,
  Plus,
  RefreshCw,
  Play,
  ArrowRight,
  AlertTriangle,
  Clock,
  TerminalSquare,
  Server,
  Key,
  ShieldAlert,
  Layers,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  Zap,
  Activity,
  FileCode,
  GitBranch,
  Lock,
  Network,
  X
} from 'lucide-react';
import { api } from '../services/api';
import { RepositoryItem, CapabilitiesResponse, HealthResponse } from '../types';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { notifyRepoSync } from '../services/repoSync';
import { RepositoryIllustration } from '../components/RepositoryIllustration';
import './overview.css';

interface OverviewProps {
  selectedRepoId?: string;
  onSelectRepo?: (id: string) => void;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export const Overview: React.FC<OverviewProps> = ({ selectedRepoId, onSelectRepo, darkMode, onToggleTheme }) => {
  const [repos, setRepos] = useState<RepositoryItem[]>([]);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [indexingActive, setIndexingActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Quick Register Modal state
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [initialTarget, setInitialTarget] = useState('');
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
      if (repoRes.status === 'rejected') setError(repoRes.reason?.message || 'Could not load the repository list.');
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
    try {
      const pending = sessionStorage.getItem('repomind_pending_repo');
      if (pending) {
        sessionStorage.removeItem('repomind_pending_repo');
        setInitialTarget(pending);
        setIsRegisterOpen(true);
      }
    } catch {}
  }, []);

  const handleTriggerIndex = async (repoId: string) => {
    if (!repoId) return;
    setIndexingActive(true);
    try {
      await api.repositories.index(repoId);
      setNotice('Repository scan queued.');
      window.dispatchEvent(new Event('rm-success'));
      await loadData();
    } catch (e) {
      setNotice('Repository scan failed.');
      console.warn('Indexing error:', e);
    } finally {
      setIndexingActive(false);
    }
  };

  const [expandedMetric, setExpandedMetric] = useState<string | null>(null);
  const [days,setDays] = useState(7);
  const [notice,setNotice] = useState('');
  const location=useLocation(), navigate=useNavigate();
  const recent = repos.filter(r=>r.last_indexed_commit && r.updated_at && Number.isFinite(Date.parse(r.updated_at))).sort((a,b)=>Date.parse(b.updated_at!)-Date.parse(a.updated_at!));
  const dayMs = 86400000;
  const today = Math.floor(Date.now() / dayMs);
  const trend = Array.from({length: days}, (_, index) => ({
    date: new Date((today - days + 1 + index) * dayMs).toISOString().slice(0, 10),
    repositories: 0,
  }));
  for (const repo of recent) {
    const index = Math.floor(Date.parse(repo.updated_at!) / dayMs) - today + days - 1;
    if (index >= 0 && index < days) trend[index].repositories += 1;
  }
  const totalIndexedCommits = repos.reduce((acc, r) => acc + (r.last_indexed_commit ? 1 : 0), 0);
  const totalSymbols = repos.reduce((acc, r) => acc + (r.symbol_count || 0), 0);
  const totalFiles = repos.reduce((acc, r) => acc + (r.file_count || 0), 0);
  const activeRepo = repos.find((r) => r.id === selectedRepoId) || repos[0];
  const demoRepo = repos.find((repo) => repo.is_demo && repo.status === 'indexed');
  useEffect(() => {
    const indexing = repos.some(repo => repo.status === 'indexing');
    if (!indexing && location.hash !== '#admin-controls') return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        if (!document.hidden) {
          const result = await api.repositories.list();
          if (active) setRepos(result.repositories);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not refresh repositories.');
      } finally {
        if (active) timer = setTimeout(refresh, indexing ? 1500 : 15000);
      }
    };
    timer = setTimeout(refresh, indexing ? 1500 : 15000);
    return () => { active = false; clearTimeout(timer); };
  }, [repos, location.hash]);

  // Group the current repository inventory by registration day. These traces
  // describe the inventory composition; they do not reconstruct past snapshots.
  const cohorts = new Map<string, {repos:number; indexed:number; symbols:number; files:number}>();
  for (const repo of repos) {
    const stamp = Date.parse(repo.created_at);
    if (!Number.isFinite(stamp)) continue;
    const day = new Date(stamp).toISOString().slice(0,10);
    const totals = cohorts.get(day) ?? {repos:0, indexed:0, symbols:0, files:0};
    totals.repos++;
    totals.indexed += Number(Boolean(repo.last_indexed_commit));
    totals.symbols += repo.symbol_count ?? 0;
    totals.files += repo.file_count ?? 0;
    cohorts.set(day, totals);
  }
  const groups = [...cohorts.entries()].sort(([a],[b])=>a.localeCompare(b)).slice(-12).map(([,totals])=>totals);
  const metrics = [
    { label:'Repositories', samples:groups.map(g=>g.repos), value:repos.length, Icon:FolderGit2, bars:true, detail:(r: RepositoryItem)=>r.status },
    { label:'Indexed revisions', samples:groups.map(g=>g.indexed), value:totalIndexedCommits, Icon:GitCommit, detail:(r: RepositoryItem)=>r.last_indexed_commit?.slice(0,8) || 'Not indexed' },
    { label:'AST symbols', samples:groups.map(g=>g.symbols), value:totalSymbols, Icon:Code2, bars:true, detail:(r: RepositoryItem)=>(r.symbol_count ?? 0).toLocaleString() },
    { label:'Source files', samples:groups.map(g=>g.files), value:totalFiles, Icon:FileCode, detail:(r: RepositoryItem)=>(r.file_count ?? 0).toLocaleString() },
  ];
  const selectedMetric = metrics.find(metric => metric.label === expandedMetric);
  const handledCommand=React.useRef('');
  useEffect(()=>{
    const action=location.state?.command;
    if(!action || loading || handledCommand.current===location.key) return;
    handledCommand.current=location.key;
    navigate(location.pathname,{replace:true,state:null});
    if(action==='add') setIsRegisterOpen(true);
    if(action==='scan') {
      if(activeRepo && !activeRepo.is_demo) void handleTriggerIndex(activeRepo.id);
      else setNotice('Select a repository to scan.');
    }
  },[location.key,location.state,loading,activeRepo,navigate]);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),4000);return ()=>clearTimeout(t)},[notice]);
  return (
    <div className={`rm-dashboard space-y-8 ${location.hash === '#admin-controls' ? 'team-dashboard' : ''}`}>
      {error && <div role="alert" className="overview-error"><span>{error}</span> <button onClick={loadData}><RefreshCw size={15}/> Refresh</button></div>}
      {location.hash === '#admin-controls' ? <AdminControls
        repositories={repos} selectedId={selectedRepoId} health={health} loading={loading}
        darkMode={darkMode} onToggleTheme={onToggleTheme}
        scanning={indexingActive}
        onRefresh={loadData} onAdd={()=>setIsRegisterOpen(true)} onSelect={onSelectRepo}
        onScan={handleTriggerIndex}
      /> : <>
      <section className="rm-card rm-overview-hero" aria-labelledby="overview-headline">
        <svg className="overview-landscape" aria-hidden="true" viewBox="0 0 900 400" preserveAspectRatio="none">
          <defs><linearGradient id="overview-wash" x2="0" y2="1"><stop stopColor="var(--ui-wave)"/><stop offset="1" stopColor="var(--ui-surface)"/></linearGradient></defs>
          <path d="M0 370C210 362 289 237 422 108S739 -72 900 172V400H0Z" fill="url(#overview-wash)"/>
        </svg>
        <div className="dashboard-hero-copy">
          <div className="overview-wordmark"><GitBranch aria-hidden="true"/><span>Repo<em>Mind</em></span></div>
          <h1 id="overview-headline" className="rm-overview-title">Repository Intelligence<br/>for Modern Engineering</h1>
          <p>Understand, explore, and manage your codebase with context-rich repository intelligence.</p>
          <div className="rm-hero-actions">
            <button className="overview-primary" onClick={()=>setIsRegisterOpen(true)}><Plus/>Add Repository</button>
            {demoRepo && <Link to="/repositories" onClick={()=>onSelectRepo?.(demoRepo.id)}><FolderGit2/>Explore demo repository <ArrowRight/></Link>}
            <Link to="/architecture"><Network/>Explore Architecture <ArrowRight/></Link>
          </div>
          {(indexingActive || activeRepo?.status==='indexing') && <ProgressPill label="Scanning repository…"/>}
        </div>
        <RepositoryIllustration/>
      </section>
      <div className="rm-metrics">
        {metrics.map(({label,value,Icon,samples,bars})=><div key={label} className="dashboard-metric">
          <span className="dashboard-metric-icon"><Icon size={20}/></span>
          <StatCard label={label} bars={bars} samples={loading || error ? [] : samples} value={loading ? <Skeleton/> : error ? <abbr title="Repository data unavailable">—</abbr> : value}/>
          <button className="metric-inspect" disabled={loading || Boolean(error)} aria-expanded={expandedMetric===label} aria-label={'Inspect '+label.toLowerCase()+' by repository'} title={samples.length>1 ? "Sparkline by repository registration day. Click for details." : "Inspect by repository"} onClick={()=>setExpandedMetric(expandedMetric===label?null:label)}><ArrowRight size={13}/></button>
        </div>)}
      </div>
      {selectedMetric && !error && <GlassCard className="metric-breakdown">
        <div className="dashboard-panel-head"><h2>{selectedMetric.label} by repository</h2><button aria-label="Close metric details" onClick={()=>setExpandedMetric(null)}><X size={17}/></button></div>
        {groups.length>1 && <p className="metric-note">Sparkline values group the current inventory by repository registration day.</p>}
        {repos.length ? <ul>{repos.map(r=><li key={r.id}><Link to="/repositories" onClick={()=>onSelectRepo?.(r.id)}>{r.name}</Link><strong>{selectedMetric.detail(r)}</strong></li>)}</ul> : <EmptyState>No repositories registered yet.</EmptyState>}
      </GlassCard>}
      <GlassCard className="rm-quick">
        <strong><Zap size={17}/>Quick Actions</strong>
        <PillButton disabled={!activeRepo||activeRepo.is_demo||indexingActive} onClick={()=>activeRepo&&handleTriggerIndex(activeRepo.id)}><Code2 size={16}/>Scan Repository</PillButton>
        <Link to="/architecture"><Layers/>Explore Architecture</Link>
        <Link to="/impact-risk"><GitBranch/>Analyze Dependencies</Link>
        <Link to="/verification"><ShieldCheck/>Run in Sandbox</Link>
      </GlassCard>
      <div className="rm-history">
        <GlassCard>
          <div className="dashboard-panel-head"><h2><Clock/>Recent index updates</h2><Link to="/repositories">View all <ArrowRight size={14}/></Link></div>
          {loading ? <Skeleton/> : recent.length===0 ? <EmptyState>{error ? 'Repository analyses unavailable.' : 'No dated index updates yet.'}</EmptyState> :
            recent.slice(0,5).map(r=>
              <Link className="rm-event" to="/architecture" onClick={()=>onSelectRepo?.(r.id)} key={r.id} title={'Explore '+r.name}>
                <FolderGit2 size={16}/><strong>{r.name}</strong>
                {r.branch && <span className="dashboard-branch"><GitBranch size={12}/>{r.branch}</span>}
                <time dateTime={r.updated_at}>{new Date(r.updated_at!).toLocaleDateString()}</time>
                <span className="dashboard-status">{r.status}</span>
              </Link>)}
        </GlassCard>
        <GlassCard>
          <div className="dashboard-panel-head rm-chart-head"><h2><Activity/>Index activity</h2>
            <div role="group" aria-label="Analysis period">{[7,30,90].map(d=><button key={d} aria-pressed={days===d} onClick={()=>setDays(d)}>{d}D</button>)}</div>
          </div>
          {loading ? <Skeleton/> : trend.some(day => day.repositories > 0) ? <>
            <small>Repositories by latest index update</small>
            <ResponsiveContainer width="100%" height={145}><AreaChart data={trend} margin={{top:12,right:15,bottom:0,left:0}}>
              <defs>
                <linearGradient id="analysis-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={'var(--teal)'} stopOpacity={.45}/>
                  <stop offset="100%" stopColor={'var(--teal)'} stopOpacity={.02}/>
                </linearGradient>
              </defs>
              <XAxis dataKey="date" tickFormatter={date=>String(date).slice(5)} fontSize={11} tickLine={false} axisLine={false}/>
              <YAxis allowDecimals={false} width={26} fontSize={11} tickLine={false} axisLine={false}/>
              <ChartTooltip contentStyle={{background:'var(--solid)',color:'var(--ink)',borderColor:'var(--line)',borderRadius:12}}/>
              <Area name="Repositories" dataKey="repositories" stroke={'var(--teal)'} strokeWidth={2.5} fill="url(#analysis-fill)" dot={days === 7}/>
            </AreaChart></ResponsiveContainer>
          </> : <EmptyState>{error ? 'Index history unavailable.' : 'No dated index updates in this period.'}</EmptyState>}
        </GlassCard>
      </div>
      <WorkspaceControls repo={activeRepo} busy={indexingActive} add={()=>setIsRegisterOpen(true)} scan={()=>activeRepo && handleTriggerIndex(activeRepo.id)}/>

      {/* =========================================================================
          QUARANTINED ASSET REGISTRY & INTELLIGENCE CAPABILITIES
          ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Quarantined Repositories Table */}
        <div className="lg:col-span-7 obsidian-card p-6 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-[var(--line)]">
            <div>
              <h2 className="text-lg font-bold rm-ink flex items-center space-x-2 font-mono">
                <FolderGit2 className="w-5 h-5 rm-accent" />
                <span>Quarantined Asset Registry</span>
              </h2>
              <p className="text-xs rm-muted mt-0.5">
                Target repositories contained for AST static intelligence &amp; dependency audit
              </p>
            </div>
            <button
              onClick={() => setIsRegisterOpen(true)}
              className="btn-cyan !py-1.5 !px-3 text-xs"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>Add Target</span>
            </button>
          </div>

          <div className="mt-4 divide-y divide-[var(--line)] max-h-[440px] overflow-y-auto pr-1 graph-scrollbar flex-1">
            {repos.length === 0 ? (
              <div className="py-12 text-center rm-muted text-xs font-mono">
                {error ? 'Repository list unavailable.' : 'No repositories registered yet.'}
              </div>
            ) : (
              repos.map((repo) => {
                const isSelected = repo.id === selectedRepoId;
                return (
                  <div
                    key={repo.id}
                    className={`py-3.5 px-3 rounded-xl flex items-center justify-between transition ${
                      isSelected ? 'bg-[var(--wash)] border border-[var(--teal)] shadow-xs' : 'hover:bg-[var(--wash)]'
                    }`}
                  >
                    <div className="flex items-center space-x-3 truncate">
                      <div className="w-8 h-8 rounded-lg rm-panel border border-[var(--line)] flex items-center justify-center shrink-0">
                        <FolderGit2 className="w-4 h-4 rm-accent" />
                      </div>
                      <div className="truncate">
                        <div className="text-xs font-bold rm-ink flex items-center space-x-2 truncate">
                          <span>{repo.name}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded rm-panel rm-muted border border-[var(--line)]">
                            {repo.source}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono rm-muted mt-0.5 flex items-center space-x-2">
                          <span>{repo.file_count || 0} files</span>
                          <span>&bull;</span>
                          <span className="rm-accent font-semibold">{repo.symbol_count || 0} symbols</span>
                          <span>&bull;</span>
                          <span>{repo.branch || '—'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0">
                          <button
                            onClick={() => handleTriggerIndex(repo.id)}
                            disabled={indexingActive}
                            className="px-2.5 py-1 rounded-lg rm-panel hover:bg-[var(--wash)] border border-[var(--line)] text-xs font-mono rm-muted hover:rm-ink transition flex items-center space-x-1"
                            title="Re-run AST Parser"
                          >
                            <RefreshCw className={`w-3 h-3 ${indexingActive ? 'animate-spin rm-accent' : ''}`} />
                            <span>Index</span>
                          </button>

                          <Link
                            to="/architecture"
                            onClick={() => {
                              if (onSelectRepo) onSelectRepo(repo.id);
                            }}
                            className="px-2.5 py-1 rounded-lg rm-panel hover:bg-[var(--wash)] border border-[var(--teal)]/40 text-xs font-mono rm-accent transition flex items-center space-x-1"
                            title="Open Architecture HUD"
                          >
                            <span>HUD</span>
                            <ArrowRight className="w-3 h-3" />
                          </Link>

                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Intelligence Capabilities Grid */}
        <div className="lg:col-span-5 obsidian-card p-6 flex flex-col">
          <div className="pb-4 border-b border-[var(--line)] flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold rm-ink flex items-center space-x-2 font-mono">
                <Zap className="w-5 h-5 text-amber-500" />
                <span>Intelligence Capabilities</span>
              </h2>
              <p className="text-xs rm-muted mt-0.5">
                Automated multi-agent AST analyzers and security engines
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono rm-panel border border-[var(--line)] rm-ink font-semibold">
              {capabilities?.models.length ?? "—"} Models
            </span>
          </div>

          <div className="mt-4 space-y-2.5 max-h-[440px] overflow-y-auto pr-1 graph-scrollbar flex-1 text-xs">
            {/* 1. Full Repository Topology Graph */}
            <Link
              to="/architecture"
              className="p-3.5 rounded-xl rm-panel hover:bg-[var(--wash)] border border-[var(--line)] hover:border-[var(--teal)] flex items-center justify-between transition group"
            >
              <div className="flex items-center space-x-3 truncate">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-600 dark:text-workspace-accent shrink-0">
                  <GitBranch className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <div className="font-bold rm-ink group-hover:text-cyan-700 transition truncate font-mono">
                    Full Repository Topology Graph
                  </div>
                  <div className="text-[11px] rm-muted truncate mt-0.5">
                    4-tier architecture flow, cyclic loop alerts &amp; ER diagrams
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 rm-muted group-hover:translate-x-0.5 transition shrink-0 ml-2" />
            </Link>

            {/* 2. Patch Intelligence & Impact */}
            <Link
              to="/patch-intelligence"
              className="p-3.5 rounded-xl rm-panel hover:bg-[var(--wash)] border border-[var(--line)] hover:border-amber-500/45 flex items-center justify-between transition group"
            >
              <div className="flex items-center space-x-3 truncate">
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 shrink-0">
                  <FileCode className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <div className="font-bold rm-ink group-hover:text-amber-600 transition truncate font-mono">
                    Patch Intelligence &amp; Impact
                  </div>
                  <div className="text-[11px] rm-muted truncate mt-0.5">
                    Contextual AST retrieval, breaking change alerts &amp; blast radius
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 rm-muted group-hover:translate-x-0.5 transition shrink-0 ml-2" />
            </Link>

            {/* 3. Automated Bug Localization */}
            <Link
              to="/bug-investigation"
              className="p-3.5 rounded-xl rm-panel hover:bg-[var(--wash)] border border-[var(--line)] hover:border-rose-500/45 flex items-center justify-between transition group"
            >
              <div className="flex items-center space-x-3 truncate">
                <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-600 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <div className="font-bold rm-ink group-hover:text-rose-600 transition truncate font-mono">
                    Automated Bug Localization
                  </div>
                  <div className="text-[11px] rm-muted truncate mt-0.5">
                    Stack-trace parser, symbol culprit ranking &amp; proposed fixes
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 rm-muted group-hover:translate-x-0.5 transition shrink-0 ml-2" />
            </Link>

            {/* 4. Docker Sandbox Verification */}
            <Link
              to="/verification"
              className="p-3.5 rounded-xl rm-panel hover:bg-[var(--wash)] border border-[var(--line)] hover:border-emerald-500/45 flex items-center justify-between transition group"
            >
              <div className="flex items-center space-x-3 truncate">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <div className="font-bold rm-ink group-hover:text-emerald-600 transition truncate font-mono">
                    Docker Sandbox Verification
                  </div>
                  <div className="text-[11px] rm-muted truncate mt-0.5">
                    Zero-day execution containment &amp; automated regression testing
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 rm-muted group-hover:translate-x-0.5 transition shrink-0 ml-2" />
            </Link>

            {/* 5. Code Intelligence & Review */}
            <Link
              to="/code-review"
              className="p-3.5 rounded-xl rm-panel hover:bg-[var(--wash)] border border-[var(--line)] hover:border-sky-500/45 flex items-center justify-between transition group"
            >
              <div className="flex items-center space-x-3 truncate">
                <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-600 shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <div className="font-bold rm-ink group-hover:text-sky-600 transition truncate font-mono">
                    Code Intelligence &amp; Review
                  </div>
                  <div className="text-[11px] rm-muted truncate mt-0.5">
                    AST complexity metrics, parameter checks &amp; symbol summarization
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 rm-muted group-hover:translate-x-0.5 transition shrink-0 ml-2" />
            </Link>

            {/* 6. Change Impact & Risk Scoring */}
            <Link
              to="/impact-risk"
              className="p-3.5 rounded-xl rm-panel hover:bg-[var(--wash)] border border-[var(--line)] hover:border-purple-500/45 flex items-center justify-between transition group"
            >
              <div className="flex items-center space-x-3 truncate">
                <div className="w-8 h-8 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-600 shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <div className="font-bold rm-ink group-hover:text-purple-600 transition truncate font-mono">
                    Change Impact &amp; Risk Scoring
                  </div>
                  <div className="text-[11px] rm-muted truncate mt-0.5">
                    7-signal explainable risk heuristic &amp; dependency blast radius
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 rm-muted group-hover:translate-x-0.5 transition shrink-0 ml-2" />
            </Link>

            {/* 7. Embedding Retrieval Engine */}
            <Link
              to="/workspace"
              className="p-3.5 rounded-xl rm-panel hover:bg-[var(--wash)] border border-[var(--line)] hover:border-indigo-500/45 flex items-center justify-between transition group"
            >
              <div className="flex items-center space-x-3 truncate">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-600 shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="truncate">
                  <div className="font-bold rm-ink group-hover:text-indigo-600 transition truncate font-mono">
                    Embedding Retrieval Engine
                  </div>
                  <div className="text-[11px] rm-muted truncate mt-0.5">
                    Vector semantic search &amp; AST code embeddings with MRR ranking
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 rm-muted group-hover:translate-x-0.5 transition shrink-0 ml-2" />
            </Link>
          </div>
        </div>
      </div>

      </>}
      {notice&&<div className="rm-notice"><Toast>{notice}</Toast></div>}
      {/* =========================================================================
          REGISTER REPOSITORY MODAL
          ========================================================================= */}
      {isRegisterOpen && <AddRepositoryDialog initialTarget={initialTarget}
        onClose={() => { setIsRegisterOpen(false); setInitialTarget(''); }}
        onRegistered={(repo, indexingError) => {
          setIsRegisterOpen(false);
          onSelectRepo?.(repo.id);
          notifyRepoSync(repo.id);
          navigate('/repositories', { state: { indexingError } });
        }} />}
    </div>
  );
};

export default Overview;
