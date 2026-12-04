import React from 'react';

interface RepoMindLogoProps {
  className?: string;
  size?: number;
  showText?: boolean;
  glow?: boolean;
  tagline?: string;
  onClick?: () => void;
}

export const RepoMindLogo: React.FC<RepoMindLogoProps> = ({
  className = '',
  size = 32,
  showText = false,
  glow = false,
  tagline,
  onClick,
}) => {
  const uid = React.useId().replace(/:/g, '_');

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => (e.key === 'Enter' || e.key === ' ' ? onClick() : undefined) : undefined}
      className={`inline-flex items-center space-x-2.5 select-none ${onClick ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-xl' : ''} ${className}`}
    >
      {/* Authentic RepoMind Isometric Crystal Prism */}
      <div
        style={{ width: size, height: size }}
        className={`relative flex items-center justify-center shrink-0 transition-transform duration-200 hover:scale-105 ${
          glow ? 'drop-shadow-[0_4px_16px_rgba(79,70,229,0.35)]' : ''
        }`}
      >
        <svg
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id={`${uid}-facet-top`} x1="20%" y1="0%" x2="80%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#818cf8" />
            </linearGradient>
            <linearGradient id={`${uid}-facet-left`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
            <linearGradient id={`${uid}-facet-right`} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#c084fc" />
              <stop offset="60%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <linearGradient id={`${uid}-core-glow`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="50%" stopColor="#e879f9" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
            <filter id={`${uid}-neon-glow`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Background Aura */}
          <circle cx="60" cy="60" r="48" fill="#030712" fillOpacity="0.85" />

          {/* Top Facet (Mind Crown) */}
          <path
            d="M60 14 L98 36 L60 58 L22 36 Z"
            fill={`url(#${uid}-facet-top)`}
            stroke="#38bdf8"
            strokeWidth="1.5"
            strokeLinejoin="round"
            opacity="0.95"
          />

          {/* Left Facet (Git Tree Repository Cortex) */}
          <path
            d="M22 36 L60 58 L60 104 L22 82 Z"
            fill={`url(#${uid}-facet-left)`}
            stroke="#0284c7"
            strokeWidth="1.5"
            strokeLinejoin="round"
            opacity="0.92"
          />

          {/* Right Facet (Neural Knowledge Graph Cortex) */}
          <path
            d="M60 58 L98 36 L98 82 L60 104 Z"
            fill={`url(#${uid}-facet-right)`}
            stroke="#a855f7"
            strokeWidth="1.5"
            strokeLinejoin="round"
            opacity="0.92"
          />

          {/* Git Branch Topology Nodes on Left Facet */}
          <path
            d="M34 50 L42 66 L52 74"
            stroke="#38bdf8"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="34" cy="50" r="3" fill="#38bdf8" filter={`url(#${uid}-neon-glow)`} />
          <circle cx="42" cy="66" r="3" fill="#38bdf8" />
          <circle cx="52" cy="74" r="3.2" fill="#7dd3fc" filter={`url(#${uid}-neon-glow)`} />

          {/* Neural Synapse Nodes on Right Facet */}
          <path
            d="M86 50 L78 66 L68 74"
            stroke="#c084fc"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="86" cy="50" r="3" fill="#c084fc" filter={`url(#${uid}-neon-glow)`} />
          <circle cx="78" cy="66" r="3" fill="#c084fc" />
          <circle cx="68" cy="74" r="3.2" fill="#e879f9" filter={`url(#${uid}-neon-glow)`} />

          {/* Central Quantum Singularity Nexus (Meeting of Git & Mind) */}
          <polygon
            points="60,44 72,58 60,72 48,58"
            fill={`url(#${uid}-core-glow)`}
            filter={`url(#${uid}-neon-glow)`}
          />
          <polygon points="60,50 67,58 60,66 53,58" fill="#ffffff" />

          {/* Isometric Center Line Accent */}
          <line
            x1="60"
            y1="72"
            x2="60"
            y2="104"
            stroke="#38bdf8"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.8"
          />
        </svg>
      </div>

      {/* Typography Label */}
      {showText && (
        <div className="flex flex-col text-left">
          <div className="flex items-center space-x-1.5">
            <span className="font-heading font-extrabold text-sm tracking-tight text-slate-900 dark:text-workspace-ink">
              RepoMind
            </span>
            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-indigo-500/10 text-indigo-600 dark:text-workspace-accent border border-indigo-500/20">
              v0.1
            </span>
          </div>
          <span className="text-[10px] font-medium text-slate-500 dark:text-workspace-secondary tracking-tight">
            {tagline || 'Repository Intelligence'}
          </span>
        </div>
      )}
    </div>
  );
};

export default RepoMindLogo;
