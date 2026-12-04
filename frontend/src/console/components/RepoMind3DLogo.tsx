import React, { useState, useRef } from 'react';

interface RepoMind3DLogoProps {
  size?: number;
  showText?: boolean;
  tagline?: string;
  interactive?: boolean;
  withChamberRings?: boolean;
  className?: string;
  onClick?: () => void;
}

export const RepoMind3DLogo: React.FC<RepoMind3DLogoProps> = ({
  size = 40,
  showText = false,
  tagline = 'Autonomous Code Intelligence',
  interactive = true,
  withChamberRings = false,
  className = '',
  onClick,
}) => {
  const [rotate, setRotate] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const uid = React.useId().replace(/:/g, '_');

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    const rotX = -(y / rect.height) * 28;
    const rotY = (x / rect.width) * 28;
    setRotate({ x: rotX, y: rotY });
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setRotate({ x: 0, y: 0 });
  };

  const handleMouseEnter = () => {
    setIsHovered(true);
  };

  return (
    <div
      ref={cardRef}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => (e.key === 'Enter' || e.key === ' ' ? onClick() : undefined) : undefined}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative inline-flex flex-col items-center justify-center select-none cursor-pointer group ${className}`}
      style={{ perspective: '900px' }}
    >
      {/* Optional Radar Reticle Rings when in the Execution Chamber */}
      {withChamberRings && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ width: size * 1.8, height: size * 1.8, transform: 'translate(-22%, -22%)' }}
        >
          <div className="absolute w-44 h-44 rounded-full border border-cyan-500/20 animate-spin-slow opacity-60" />
          <div className="absolute w-36 h-36 rounded-full border border-dashed border-indigo-500/30 opacity-75" />
          <div className="absolute w-28 h-28 rounded-full border border-cyan-500/15" />
          <div className="absolute w-40 h-40 rounded-full bg-radial from-cyan-500/10 via-transparent to-transparent pointer-events-none animate-pulse" />
        </div>
      )}

      {/* 3D Interactive Container for the Authentic RepoMind Logo */}
      <div
        className="relative flex items-center justify-center transition-transform duration-200 ease-out"
        style={{
          width: size,
          height: size,
          transformStyle: 'preserve-3d',
          transform: `rotateX(${rotate.x}deg) rotateY(${rotate.y}deg) scale(${isHovered ? 1.08 : 1})`,
        }}
      >
        {/* Floating Specular Shadow */}
        <div
          className="absolute rounded-full filter blur-md transition-all duration-300 pointer-events-none"
          style={{
            width: size * 0.9,
            height: size * 0.28,
            bottom: -size * 0.12,
            backgroundColor: 'rgba(56, 189, 248, 0.25)',
            transform: `rotateX(75deg) scale(${isHovered ? 1.2 : 1})`,
          }}
        />

        {/* AUTHENTIC REPOMIND EMBLEM SVG */}
        <svg
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full drop-shadow-[0_4px_16px_rgba(56,189,248,0.25)] transition-all duration-200"
          style={{ transform: 'translateZ(12px)' }}
        >
          <defs>
            {/* Top Mind Crown Gradient */}
            <linearGradient id={`${uid}-facet-top`} x1="20%" y1="0%" x2="80%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#818cf8" />
            </linearGradient>

            {/* Left Git Tree Cortex Gradient */}
            <linearGradient id={`${uid}-facet-left`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>

            {/* Right Neural Cortex Gradient */}
            <linearGradient id={`${uid}-facet-right`} x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#c084fc" />
              <stop offset="60%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>

            {/* Central Singularity Nexus Core Glow */}
            <linearGradient id={`${uid}-core-glow`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="50%" stopColor="#e879f9" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>

            {/* Neon Glow Filter */}
            <filter id={`${uid}-neon-glow`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Background Ambient Dark Plate */}
          <circle cx="60" cy="60" r="48" fill="#030712" fillOpacity="0.85" />

          {/* 3D Isometric Crystal Prism Facets */}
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
            className="animate-pulse"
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

      {/* Optional Typography Label */}
      {showText && (
        <div className="mt-3 flex flex-col items-center text-center">
          <div className="flex items-center space-x-1.5">
            <span className="font-sans font-extrabold text-base tracking-tight text-white">
              RepoMind
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-400 border border-indigo-500/30">
              v0.1
            </span>
          </div>
          <span className="text-[11px] font-medium text-slate-400 tracking-tight mt-0.5">
            {tagline}
          </span>
        </div>
      )}
    </div>
  );
};

export default RepoMind3DLogo;
