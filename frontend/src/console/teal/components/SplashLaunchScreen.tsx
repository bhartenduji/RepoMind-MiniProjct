import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, Zap, Terminal, Activity, Lock, Bug, CheckCircle2 } from 'lucide-react';
import { RepoMindLogo } from './RepoMindLogo';

interface SplashLaunchScreenProps {
  onComplete: () => void;
}

export const SplashLaunchScreen: React.FC<SplashLaunchScreenProps> = ({ onComplete }) => {
  const [launching, setLaunching] = useState<boolean>(false);

  const handleStartSystem = () => {
    if (launching) return;
    setLaunching(true);
    setTimeout(() => {
      onComplete();
    }, 350);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-[#06070a] overflow-y-auto select-none transition-opacity duration-300 py-10 px-4 ${
        launching ? 'opacity-85 scale-[0.99]' : 'opacity-100'
      }`}
    >
      {/* Background Cyber Amber Grid & Ambient Glow */}
      <div className="absolute inset-0 cyber-grid opacity-35 pointer-events-none" />

      {/* Atmospheric Amber & Dark Canyon Radial Flares */}
      <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-amber-600/10 rounded-full blur-[140px] pointer-events-none animate-pulse-slow" />
      <div className="absolute bottom-1/4 right-1/4 w-[450px] h-[450px] bg-amber-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[650px] bg-amber-900/10 rounded-full blur-[180px] pointer-events-none" />

      <div className="relative z-10 max-w-4xl w-full mx-auto flex flex-col items-center text-center my-auto">
        {/* Top Monospaced Security Tag */}
        <div className="inline-flex items-center space-x-2.5 px-3.5 py-1.5 rounded-full bg-amber-950/40 border border-amber-500/30 text-amber-400 text-xs font-mono font-semibold tracking-[0.16em] uppercase mb-6 shadow-inner">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span>CASEMATE // ZERO-DAY REPOSITORY CONTAINMENT ENGINE</span>
        </div>

        {/* Hero 3D Amber Cube Centerpiece */}
        <div className="relative w-44 h-44 mb-6 flex items-center justify-center">
          {/* Orbital Rotating Reticle Rings */}
          <div
            className="absolute inset-0 rounded-full border border-dashed border-amber-400/40 animate-spin"
            style={{ animationDuration: '24s' }}
          />
          <div
            className="absolute -inset-3 rounded-full border border-amber-500/20 animate-spin"
            style={{ animationDirection: 'reverse', animationDuration: '18s' }}
          />
          <div className="absolute -inset-6 rounded-full border border-amber-400/10 animate-pulse-slow" />

          {/* Centered Glowing 3D Amber Cube with Frozen Threat Inside */}
          <div className="relative flex items-center justify-center filter drop-shadow-[0_0_35px_rgba(245,158,11,0.55)]">
            <RepoMindLogo size={130} glow={true} />
          </div>

          {/* HUD Target Pin Badges */}
          <div className="absolute -top-1 -right-8 px-2 py-0.5 rounded bg-amber-950/90 border border-amber-500/40 text-[10px] font-mono text-amber-300">
            ISOLATED
          </div>
          <div className="absolute -bottom-1 -left-8 px-2 py-0.5 rounded bg-slate-950/90 border border-slate-800 text-[10px] font-mono text-slate-400">
            LATENCY &lt; 0.4s
          </div>
        </div>

        {/* Wide-Tracked Capital Typography Header */}
        <h1 className="text-3xl sm:text-5xl md:text-6xl font-black text-white tracking-tight uppercase max-w-3xl leading-[1.1] mb-4">
          Code Intelligence <br className="hidden sm:inline" />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500">
            In A Sealed Sandbox
          </span>
        </h1>

        <p className="text-sm sm:text-base text-slate-400 max-w-xl mb-8 leading-relaxed font-sans">
          Execute automated AST inspection, isolate dependency vulnerabilities, and contain codebase risk inside an enterprise-grade execution chamber.
        </p>

        {/* Telemetry HUD Cards (Hard Metrics Side-by-Side) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full max-w-2xl mb-8 font-mono text-left">
          <div className="amber-glass-card p-3 rounded-xl border border-amber-500/20">
            <span className="text-[10px] uppercase text-slate-400 block tracking-wider">Containment</span>
            <span className="text-lg sm:text-xl font-bold text-amber-400 block mt-0.5">100.0%</span>
            <span className="text-[10px] text-slate-500 block">Zero leakages</span>
          </div>
          <div className="amber-glass-card p-3 rounded-xl border border-amber-500/20">
            <span className="text-[10px] uppercase text-slate-400 block tracking-wider">Analysis Latency</span>
            <span className="text-lg sm:text-xl font-bold text-white block mt-0.5">&lt; 1.2s</span>
            <span className="text-[10px] text-slate-500 block">AST tree scan</span>
          </div>
          <div className="amber-glass-card p-3 rounded-xl border border-amber-500/20">
            <span className="text-[10px] uppercase text-slate-400 block tracking-wider">Health Index</span>
            <span className="text-lg sm:text-xl font-bold text-emerald-400 block mt-0.5">98 / 100</span>
            <span className="text-[10px] text-slate-500 block">Operational</span>
          </div>
          <div className="amber-glass-card p-3 rounded-xl border border-amber-500/20">
            <span className="text-[10px] uppercase text-slate-400 block tracking-wider">Cycles / Hotspots</span>
            <span className="text-lg sm:text-xl font-bold text-amber-300 block mt-0.5">0 Defect</span>
            <span className="text-[10px] text-slate-500 block">Clear isolation</span>
          </div>
        </div>

        {/* Dual Primary Call-to-Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-3.5 w-full justify-center max-w-md">
          {/* Glowing Amber Action Button */}
          <button
            onClick={handleStartSystem}
            disabled={launching}
            className={`w-full sm:w-auto px-8 py-3.5 rounded-xl amber-button-primary font-mono text-xs sm:text-sm font-bold tracking-[0.12em] uppercase flex items-center justify-center space-x-2.5 transition-all duration-300 cursor-pointer ${
              launching ? 'scale-95 shadow-amber-glow-lg' : ''
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-slate-950" />
            <span>{launching ? 'INITIALIZING ENGINE...' : 'ENTER SECURITY CONSOLE'}</span>
            <ArrowRight className="w-4 h-4 text-slate-950" />
          </button>

          {/* Secondary Outline Button */}
          <button
            onClick={handleStartSystem}
            disabled={launching}
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl amber-button-secondary font-mono text-xs font-semibold tracking-wider uppercase transition cursor-pointer"
          >
            LAUNCH SANDBOX
          </button>
        </div>

        {/* Technical Footer Specifications */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-5 text-xs font-mono text-slate-500 border-t border-slate-900 pt-6 w-full max-w-xl">
          <div className="flex items-center space-x-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            <span>Sealed Sandbox Active</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>FastAPI Backend 200 OK</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            <span>AST Multi-Agent Mesh</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SplashLaunchScreen;
