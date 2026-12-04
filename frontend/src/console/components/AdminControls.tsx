import React, { Suspense, useEffect, useRef, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Activity, ArrowLeft, ArrowUpRight, Box, ChevronLeft, ChevronRight, FolderGit2, List, Maximize2, Minus, Moon, Plus, RefreshCw, Search, ShieldCheck, Sun, X } from 'lucide-react';
import type { HealthResponse, RepositoryItem } from '../types';
import { AdminRepositoryDetails } from './AdminRepositoryDetails';
import './admin-controls.css';

const OfficeScene = React.lazy(() => import('./AdminOfficeScene').then(m => ({ default: m.AdminOfficeScene })));
interface Props {
  repositories: RepositoryItem[]; selectedId?: string; health: HealthResponse | null;
  loading: boolean; scanning: boolean; onRefresh: () => void; onAdd: () => void;
  onSelect?: (id: string) => void; onScan: (id: string) => void;
  darkMode: boolean; onToggleTheme: () => void;
}
class OfficeBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <div className="team-office-fallback"><Box size={36}/><strong>Office preview unavailable</strong><p>Select a repository from the list to explore all its details.</p></div> : this.props.children; }
}
export function AdminControls(props: Props) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [view, setView] = useState<'office' | 'list'>('office');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [resetKey, setResetKey] = useState(0);
  const [page, setPage] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const openingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduceMotion = useReducedMotion();
  const statuses = [...new Set(props.repositories.map(repo => repo.status))].sort();
  const filtered = useMemo(() => props.repositories.filter(repo => (!status || repo.status === status) && repo.name.toLowerCase().includes(query.trim().toLowerCase())), [props.repositories, query, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / 9));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleRepos = filtered.slice(currentPage * 9, currentPage * 9 + 9);
  const selected = props.repositories.find(repo => repo.id === props.selectedId);
  const services = Object.entries(props.health?.services ?? {});
  const indexed = props.repositories.filter(repo => repo.status === 'indexed').length;
  useEffect(() => { setPage(0); }, [query, status]);
  useEffect(() => { if (!selected) { setDetailsOpen(false); setFocusId(null); } }, [selected]);
  useEffect(() => { if (!props.scanning) setRefreshKey(key => key + 1); }, [props.scanning]);
  useEffect(() => () => { if (openingTimer.current) clearTimeout(openingTimer.current); }, []);
  useEffect(() => {
    if (!detailsOpen) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = oldOverflow; };
  }, [detailsOpen]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { if (openingTimer.current) clearTimeout(openingTimer.current); openingTimer.current = null; setDetailsOpen(false); setFocusId(null); setServicesOpen(false); } };
    window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close);
  }, []);
  const select = (id: string) => {
    if (openingTimer.current) clearTimeout(openingTimer.current);
    props.onSelect?.(id);
    setFocusId(id);
    openingTimer.current = setTimeout(() => { openingTimer.current = null; setDetailsOpen(true); }, reduceMotion ? 0 : 620);
  };
  const closeDetails = () => { if (openingTimer.current) clearTimeout(openingTimer.current); openingTimer.current = null; setDetailsOpen(false); setFocusId(null); };
  const refresh = () => { props.onRefresh(); setRefreshKey(key => key + 1); };
  const resetCamera = () => { setFocusId(null); setZoom(1); setResetKey(key => key + 1); };
  return <section className="team-console" aria-labelledby="team-panel-heading">
    <header className="team-panel-heading"><div className="team-identity"><span className="team-brand-mark"><ShieldCheck size={22}/></span><div><p>REPOMIND WORKSPACE</p><h1 id="team-panel-heading">Admin / Team Lead</h1></div></div><div className="team-heading-actions"><button onClick={refresh} disabled={props.loading} aria-label="Refresh repositories and services"><RefreshCw size={16} className={props.loading ? 'team-spin' : ''}/><span>Refresh</span></button><button className="team-primary" onClick={props.onAdd}><Plus size={16}/>Add repository</button></div></header>
    <div className="team-workspace-bar"><div className="team-view-switch" aria-label="Workspace view"><button aria-pressed={view === 'office'} onClick={() => setView('office')}><Box size={15}/>Office</button><button aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={15}/>Repositories</button></div><div className="team-summary"><span><i className="team-status-dot"/>{indexed} indexed</span><span>{props.repositories.length} repositories</span></div><button className="team-service-button" onClick={() => setServicesOpen(!servicesOpen)} aria-expanded={servicesOpen}><Activity size={15}/>Services<ChevronRight size={13}/></button></div>
    {servicesOpen && <section className="team-services" aria-label="Service health"><div><strong>Service health</strong><Link to="/settings">System settings<ArrowUpRight size={14}/></Link></div><dl>{services.length ? services.map(([name, value]) => <div key={name}><dt>{name.replace(/_/g, ' ')}</dt><dd data-available={value === 'available'}>{value?.replace(/_/g, ' ') ?? 'Unknown'}</dd></div>) : <p>Service status unavailable. Refresh to try again.</p>}</dl></section>}
    <div className="team-workspace"><div className="team-office-area">
      <div className="team-office-toolbar"><div className="team-welcome"><span className="team-tiny-label">YOUR ENGINEERING FLOOR</span><h2>A place for every project.</h2><p>Select a desk to explore its repository.</p></div><div className="team-floor-actions">{selected && <button onClick={() => select(selected.id)} aria-expanded={detailsOpen}><Maximize2 size={15}/><span>Repository details</span></button>}<button disabled={!selected || props.scanning || selected.status === 'indexing'} className="team-scan" onClick={() => selected && props.onScan(selected.id)}><RefreshCw size={14}/>{props.scanning ? 'Scanning…' : 'Scan selected'}</button></div></div>
      <div className="team-filter-row"><label className="team-search"><Search size={15}/><input aria-label="Find a repository" placeholder="Find a repository…" value={query} onChange={event => setQuery(event.target.value)}/>{query && <button onClick={() => setQuery('')} aria-label="Clear repository search"><X size={13}/></button>}</label><select aria-label="Filter repositories by index status" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{statuses.map(item => <option key={item} value={item}>{item.replace(/_/g, ' ')}</option>)}</select></div>
      {props.loading && !props.repositories.length ? <div className="team-office-fallback" role="status"><RefreshCw className="team-spin" size={28}/>Loading your workspace…</div> : filtered.length === 0 ? <div className="team-office-fallback"><FolderGit2 size={35}/><strong>{props.repositories.length ? 'No matching repositories' : 'Your office is ready'}</strong><p>{props.repositories.length ? 'Try a different name or index status.' : 'Add a repository to give it a desk in your workspace.'}</p><button className="team-primary" onClick={props.repositories.length ? () => { setQuery(''); setStatus(''); } : props.onAdd}>{props.repositories.length ? 'Clear filters' : 'Add repository'}</button></div> : view === 'office' ? <div className="team-scene-wrap"><OfficeBoundary><Suspense fallback={<div className="team-office-fallback" role="status">Opening the office…</div>}><OfficeScene darkMode={props.darkMode} repositories={visibleRepos} selectedId={props.selectedId} focusId={focusId} onSelect={select} zoom={zoom} resetKey={resetKey}/></Suspense></OfficeBoundary><div className="team-camera-controls" aria-label="Office camera controls"><button onClick={() => setZoom(z => Math.min(1.5, z + .15))} disabled={zoom >= 1.5} aria-label="Zoom in"><Plus size={17}/></button><button onClick={() => setZoom(z => Math.max(.7, z - .15))} disabled={zoom <= .7} aria-label="Zoom out"><Minus size={17}/></button><button onClick={resetCamera} aria-label="Reset office camera"><Maximize2 size={16}/></button></div>{selected && <div className="team-floating-repo" aria-live="polite"><span className="team-tiny-label">SELECTED DESK</span><strong>{selected.name}</strong><small>{selected.file_count.toLocaleString()} files · {selected.symbol_count.toLocaleString()} symbols</small><button onClick={() => select(selected.id)}>Open workspace <ArrowUpRight size={14}/></button></div>}<div className="team-scene-caption"><span><i className="team-status-dot"/>Live repository inventory</span><span>Drag to orbit · Use + / − to zoom</span></div></div> : <div className="team-repo-list">{filtered.map(repo => <button key={repo.id} className={selected?.id === repo.id ? 'selected' : ''} onClick={() => select(repo.id)}><span className="team-list-icon"><FolderGit2 size={20}/></span><span className="team-list-name"><strong>{repo.name}</strong><small>{repo.branch || 'No branch recorded'} · {repo.source}</small></span><span className="team-list-count">{repo.file_count.toLocaleString()} files</span><span className={`team-repo-status status-${repo.status}`}>{repo.status.replace(/_/g, ' ')}</span><ChevronRight size={16}/></button>)}</div>}
      {view === 'office' && filtered.length > 0 && <div className="team-office-footer"><div className="team-desk-shortcuts" aria-label="Select repository desk">{visibleRepos.map((repo, index) => <button key={repo.id} title={repo.name} className={repo.id === selected?.id ? 'selected' : ''} onClick={() => select(repo.id)}><span>{currentPage * 9 + index + 1}</span>{repo.name}</button>)}</div>{pageCount > 1 && <div className="team-floor-pagination"><button disabled={currentPage === 0} onClick={() => { setPage(currentPage - 1); resetCamera(); }} aria-label="Previous office floor"><ChevronLeft size={16}/></button><span>Floor {currentPage + 1} / {pageCount}</span><button disabled={currentPage === pageCount - 1} onClick={() => { setPage(currentPage + 1); resetCamera(); }} aria-label="Next office floor"><ChevronRight size={16}/></button></div>}</div>}
    </div></div>
    <footer className="team-panel-footer"><span><ShieldCheck size={14}/>Repository exploration & scan controls</span><Link to="/reports">Open engineering reports<ArrowUpRight size={14}/></Link></footer>
    {createPortal(<AnimatePresence>{detailsOpen && selected && <motion.div className="team-detail-screen" role="dialog" aria-modal="true" aria-label={`${selected.name} repository workspace`} initial={reduceMotion ? false : {opacity:0, scale:.86, y:80, clipPath:'inset(30% 24% round 28px)'}} animate={{opacity:1, scale:1, y:0, clipPath:'inset(0% 0% round 0px)'}} exit={reduceMotion ? {opacity:0} : {opacity:0, scale:.9, y:50, clipPath:'inset(26% 20% round 28px)'}} transition={{duration:reduceMotion ? 0 : .55, ease:[.2,.8,.2,1]}}>
      <header className="team-detail-screen-header"><button onClick={closeDetails} className="team-detail-back"><ArrowLeft size={19}/>Back to office</button><div className="team-detail-screen-title"><span className="team-tiny-label">REPOSITORY WORKSPACE</span><h1>{selected.name}</h1><p>{selected.branch || 'No branch recorded'} <span className={`team-repo-status status-${selected.status}`}>{selected.status.replace(/_/g,' ')}</span></p></div><div className="team-detail-screen-actions"><button onClick={() => setRefreshKey(key => key + 1)}><RefreshCw size={16}/>Refresh data</button><button onClick={props.onToggleTheme} aria-label={props.darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
        title={props.darkMode ? 'Switch to light theme' : 'Switch to dark theme'}>
        {props.darkMode ? <Sun size={17}/> : <Moon size={17}/>}
      </button><button onClick={closeDetails} aria-label="Close repository workspace"><X size={18}/></button></div></header>
      <AdminRepositoryDetails key={selected.id} repo={selected} refreshKey={refreshKey}/>
    </motion.div>}</AnimatePresence>, document.body)}
  </section>;
}
