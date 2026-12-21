import { useReducedMotionPreference } from '../useReducedMotionPreference';
import { motion } from 'framer-motion';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderGit2,
  GitFork, GitBranch,
  TerminalSquare,
  FileDiff,
  Bug,
  CheckSquare,
  FlaskConical,
  ShieldAlert,
  ShieldCheck,
  BarChart3,
  Settings,
  Pin, PinOff, X,
  Sun,
  Moon,
  Compass,
  Users
} from 'lucide-react';
import { api } from '../services/api';
import { HealthResponse } from '../types';
import { DevelopersModal } from './DevelopersModal';

interface SidebarProps {
  activePath: string;
  mobileOpen: boolean;
  onNavigate: () => void;
  darkMode: boolean;
  setDarkMode: (val: boolean) => void;
  onOpenLanding?: () => void;
}

interface NavSection {
  title: string;
  items: {
    path: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[];
}

export const navSections: NavSection[] = [
  {
    title: 'WORKSPACE',
    items: [
      { path: '/', label: 'Overview', icon: LayoutDashboard },
      { path: '/access', label: 'People & Permissions', icon: Users },
      { path: '/#admin-controls', label: 'Repository Office', icon: ShieldCheck },
      { path: '/repositories', label: 'Repositories', icon: FolderGit2 },
      { path: '/architecture', label: 'Architecture', icon: GitFork },
      { path: '/workspace', label: 'Workspace Studio', icon: TerminalSquare },
    ],
  },
  {
    title: 'CODE ANALYSIS',
    items: [
      { path: '/patch-intelligence', label: 'Patch Intel', icon: FileDiff },
      { path: '/bug-investigation', label: 'Bug Analysis', icon: Bug },
      { path: '/code-review', label: 'Code Review', icon: CheckSquare },
      { path: '/verification', label: 'Test & Verify', icon: FlaskConical },
      { path: '/impact-risk', label: 'Impact & Risk', icon: ShieldAlert },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { path: '/reports', label: 'Reports & Telemetry', icon: BarChart3 },
      { path: '/settings', label: 'Settings & Status', icon: Settings },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({ activePath, mobileOpen, darkMode, setDarkMode, onOpenLanding, onNavigate }) => {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [tip, setTip] = useState<{label: string; y: number} | null>(null);
  const hoverTimer = useRef<number>();
  const rail = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotionPreference();
  const expanded = pinned || hovered || keyboardFocus || mobileOpen;

  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  useEffect(() => {
    if (!mobileOpen) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    return () => {
      setKeyboardFocus(false);
      setHovered(false);
      if (opener?.isConnected) opener.focus({preventScroll:true});
    };
  }, [mobileOpen]);

  function enterRail(event: React.PointerEvent) {
    if (event.pointerType === 'touch' || mobileOpen) return;
    clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHovered(true), 360);
  }
  function leaveRail() {
    clearTimeout(hoverTimer.current);
    setHovered(false);
    setTip(null);
  }
  function describe(event: React.PointerEvent<HTMLElement>) {
    if (expanded || event.pointerType === 'touch') return;
    const button = (event.target as Element).closest<HTMLElement>('[data-tip]');
    if (!button || !rail.current) return setTip(null);
    const bounds = button.getBoundingClientRect();
    setTip({label:button.dataset.tip!, y:bounds.top + bounds.height / 2 - rail.current.getBoundingClientRect().top});
  }
  function handleKeys(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !mobileOpen) {
      leaveRail();
      setKeyboardFocus(false);
    }
    if (!mobileOpen || event.key !== 'Tab') return;
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button,a[href]'))
      .filter(control => control.getClientRects().length);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(false);
  const [isDevsModalOpen, setIsDevsModalOpen] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    const fetchStatus = async () => {
      try {
        const res = await api.health.getHealth();
        if (mounted) {
          setHealth(res);
          setIsOnline(true);
        }
      } catch {
        if (mounted) {
          setIsOnline(false);
          setHealth(null);
        }
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 15000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  const status = !isOnline ? 'Offline' : health?.status === 'degraded' ? 'Degraded' : 'Connected';
  return <>
    <div className="rm-rail-slot">
      <aside id="workspace-navigation" ref={rail} className="rm-sidebar workspace-rail"
        role={mobileOpen ? 'dialog' : undefined} aria-modal={mobileOpen || undefined} aria-label="Workspace sidebar"
        data-expanded={expanded} data-pinned={pinned}
        onPointerEnter={enterRail} onPointerLeave={leaveRail} onPointerOver={describe}
        onFocusCapture={event => { if (event.target.matches(':focus-visible')) setKeyboardFocus(true); }}
        onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false); }}
        onKeyDown={handleKeys}>
        <div className="rail-surface" aria-hidden="true"/>
        <Link to="/" onClick={onNavigate} className="rail-brand rail-row" aria-label="RepoMind overview" data-tip="RepoMind overview">
          <GitBranch size={25}/><span className="rail-label">RepoMind</span>
        </Link>
        <button className="rail-pin rail-row" aria-pressed={pinned} aria-label={pinned ? 'Unpin sidebar' : 'Pin sidebar'}
          data-tip={pinned ? 'Unpin sidebar' : 'Pin sidebar'} onClick={()=>setPinned(!pinned)}>
          {pinned ? <PinOff size={14}/> : <Pin size={14}/>}
          <span className="rail-label">{pinned ? 'Unpin sidebar' : 'Pin sidebar'}</span>
        </button>
        <button ref={closeButton} className="rail-mobile-close rail-row" aria-label="Close sidebar" onClick={onNavigate}>
          <X size={16}/><span>Close sidebar</span>
        </button>
        <motion.nav layoutScroll aria-label="Workspace pages" className="rail-scroll" onScroll={()=>setTip(null)}>
          {navSections.map(section => <div role="group" aria-label={section.title} key={section.title}>
            {section.items.map(({path,label,icon:Icon}, index) => <Link key={path} to={path} onClick={onNavigate}
              className="rail-row" data-tip={label} aria-label={label} aria-current={activePath === path ? 'page' : undefined}
              style={{'--label-delay': index * 16 + 'ms'} as React.CSSProperties}>
              {activePath === path && <motion.i aria-hidden="true" className="rm-active-indicator"
                layoutId="sidebar-selection" transition={reduced ? {duration:0} : {type:'spring',stiffness:460,damping:43}}/>}
              <Icon className="rail-icon"/><span className="rail-label">{label}</span>
            </Link>)}
          </div>)}
          <div className="rail-tools">
            {onOpenLanding && <button className="rail-row" aria-label="Landing Showcase" data-tip="Landing Showcase" onClick={onOpenLanding}>
              <Compass size={16}/><span className="rail-label">Landing Showcase</span></button>}
            <button className="rail-row" data-tip="Meet the Developers" aria-label="Meet the Developers" onClick={()=>setIsDevsModalOpen(true)}>
              <Users size={16}/><span className="rail-label">Meet the Developers</span></button>
          </div>
        </motion.nav>
        <div className="rail-footer">
          <button className="rail-row" aria-label="Toggle Light / Dark mode" aria-pressed={darkMode} data-tip="Switch theme"
            onClick={()=>setDarkMode(!darkMode)}>
            {darkMode ? <Moon size={15}/> : <Sun size={15}/>}
            <span className="rail-label">{darkMode ? 'Dark theme' : 'Light theme'}</span>
          </button>
          <span className="rail-health rail-label" data-status={status}>FastAPI · {status}</span>
        </div>
        {!expanded && tip && <span className="navigation-tip rail-tip" style={{top:tip.y}} aria-hidden="true">{tip.label}</span>}
      </aside>
    </div>
    <DevelopersModal isOpen={isDevsModalOpen} onClose={()=>setIsDevsModalOpen(false)}/>
  </>;
};
export default Sidebar;
