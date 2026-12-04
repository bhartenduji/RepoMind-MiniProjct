import React, { useEffect, useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderGit2,
  GitFork,
  TerminalSquare,
  FileDiff,
  Bug,
  Code2,
  FlaskConical,
  Shield,
  BarChart3,
  Settings
} from 'lucide-react';
import { api } from '../services/api';
import { HealthResponse } from '../types';

interface SidebarProps {
  darkMode?: boolean;
  setDarkMode?: (val: boolean) => void;
}

interface NavSection {
  title: string;
  items: {
    path: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    tag?: string;
  }[];
}

const navSections: NavSection[] = [
  {
    title: 'WORKSPACE',
    items: [
      { path: '/', label: 'Overview', icon: LayoutDashboard },
      { path: '/repositories', label: 'Repositories', icon: FolderGit2 },
      { path: '/architecture', label: 'Architecture', icon: GitFork },
      { path: '/workspace', label: 'Workspace Studio', icon: TerminalSquare, tag: 'LIVE' },
    ],
  },
  {
    title: 'CODE ANALYSIS',
    items: [
      { path: '/patch-intelligence', label: 'Patch Intel', icon: FileDiff },
      { path: '/bug-investigation', label: 'Bug Analysis', icon: Bug },
      { path: '/code-review', label: 'Code Review', icon: Code2 },
      { path: '/verification', label: 'Test & Verify', icon: FlaskConical },
      { path: '/impact-risk', label: 'Impact & Risk', icon: Shield },
    ],
  },
  {
    title: 'SYSTEM',
    items: [
      { path: '/reports', label: 'Telemetry & Audit', icon: BarChart3 },
      { path: '/settings', label: 'Engine Settings', icon: Settings },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);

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
          // Keep true for offline fallback mode
          setIsOnline(true);
        }
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 30000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <aside className="dashboard-sidebar w-[248px] h-full bg-[#0C2233] text-[#D6E2EB] flex flex-col shrink-0 select-none z-20 relative overflow-hidden">
      {/* Brand Header */}
      <Link
        to="/"
        className="h-[68px] px-5 flex items-center justify-between cursor-pointer group transition-colors relative z-10"
        title="RepoMind - Codebase Intelligence"
      >
        <div className="flex items-center space-x-3">
          {/* Approved RepoMind Geometric Filled Hexagonal Logo matching Image 1 */}
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#00A8A0] via-[#008C87] to-[#0A3C42] flex items-center justify-center shadow-lg shadow-[#008C87]/40 border border-[#00C2B8]/50 shrink-0">
            <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6">
              {/* Top Face */}
              <polygon points="14,3 24,8.5 14,14 4,8.5" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.2" />
              {/* Left Face */}
              <polygon points="4,8.5 14,14 14,25 4,19.5" fill="#00A8A0" stroke="#FFFFFF" strokeWidth="1.2" />
              {/* Right Face */}
              <polygon points="14,14 24,8.5 24,19.5 14,25" fill="#005B58" stroke="#FFFFFF" strokeWidth="1.2" />
              {/* Center Glowing Node */}
              <circle cx="14" cy="14" r="2.2" fill="#FFFFFF" />
              <circle cx="14" cy="14" r="4.5" fill="#5EEAD4" fillOpacity="0.4" />
            </svg>
          </div>
          <div className="flex flex-col text-left">
            <div className="flex items-center space-x-1.5">
              <span className="font-bold text-[15px] tracking-tight text-white font-sans">RepoMind</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#16394A] text-[#71B5B1] border border-[#008C87]/40 font-mono font-medium">
                v2.4
              </span>
            </div>
            <span className="text-[9px] text-[#7192A4] font-semibold tracking-wider uppercase mt-0.5">
              CODEBASE INTELLIGENCE
            </span>
          </div>
        </div>
      </Link>

      {/* Navigation Sections */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4 relative z-10 pb-28">
        {navSections.map((section) => (
          <div key={section.title} className="space-y-1">
            <div className="text-[10px] font-mono tracking-wider text-[#648498] font-bold uppercase px-3 py-1">
              {section.title}
            </div>
            {section.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all duration-150 ${
                      isActive
                        ? 'bg-[#008C87] text-white font-semibold shadow-md shadow-[#008C87]/25'
                        : 'text-[#C2D6E4] hover:text-white hover:bg-[#16394A]'
                    }`
                  }
                >
                  <div className="flex items-center space-x-3 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </div>
                  {item.tag && (
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#091D2C] text-[#2DD4BF] border border-[#008C87]/50 font-bold tracking-wider">
                      {item.tag}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Prominent Teal Wave & Contour Graphic Anchored at Bottom (Always Visible, matching Image 1) */}
      <div className="absolute bottom-0 left-0 w-full h-36 pointer-events-none overflow-hidden z-0">
        {/* Subtle dot matrix in sidebar bottom */}
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage: 'radial-gradient(#00C2B8 1px, transparent 1px)',
            backgroundSize: '16px 16px',
          }}
        />

        {/* Soft Cyan Ambient Glow Orb */}
        <div
          className="absolute -bottom-10 -left-10 w-44 h-44 rounded-full blur-[40px] opacity-35"
          style={{ background: 'radial-gradient(circle, #00E5D8 0%, #008C87 70%, transparent 100%)' }}
        />

        <svg viewBox="0 0 248 140" fill="none" className="absolute bottom-0 left-0 w-full h-full opacity-90">
          <path
            d="M-20 90 C 40 45, 100 110, 170 65 C 210 40, 240 75, 270 55 L 270 140 L -20 140 Z"
            fill="url(#wave-sidebar-teal-grad)"
          />
          <path
            d="M-20 105 C 50 75, 120 115, 190 85 C 230 68, 250 92, 270 80"
            stroke="#00E5D8"
            strokeWidth="1.8"
            opacity="0.85"
          />
          <path
            d="M-20 75 C 60 95, 130 55, 200 80 C 230 92, 250 65, 270 70"
            stroke="#2DD4BF"
            strokeWidth="1.2"
            opacity="0.65"
          />
          <path
            d="M-20 120 C 40 100, 110 128, 180 102 C 220 88, 250 110, 270 100"
            stroke="#FFFFFF"
            strokeWidth="0.9"
            opacity="0.45"
          />
          <defs>
            <linearGradient id="wave-sidebar-teal-grad" x1="0" y1="0" x2="248" y2="140" gradientUnits="userSpaceOnUse">
              <stop stopColor="#00A8A0" stopOpacity="0.45" />
              <stop offset="60%" stopColor="#008C87" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#0C2233" stopOpacity="0.05" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </aside>
  );
};

export default Sidebar;
