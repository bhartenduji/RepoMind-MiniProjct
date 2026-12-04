
import React, { memo } from "react";

/**
 * Lightweight, high-performance CSS and SVG Canvas alternative.
 * Eliminates WebGL context loss errors, GPU memory exhaustion, and crashes
 * while delivering a 60fps cinematic tech workspace visual.
 */
export const ExperienceCanvas: React.FC = memo(() => {
  return (
    <div className="rm-experience-canvas w-full h-full relative overflow-hidden pointer-events-none select-none">
      {/* Dynamic Ambient Mesh Glows */}
      <div className="absolute top-1/4 left-1/3 w-[500px] h-[500px] rounded-full bg-[#008C87] opacity-[0.12] blur-[100px] animate-ambient-pulse" />
      <div className="absolute bottom-1/3 right-1/4 w-[600px] h-[600px] rounded-full bg-[#38BDF8] opacity-[0.08] blur-[120px] animate-ambient-pulse" style={{ animationDelay: '-5s' }} />

      {/* Isometric Glowing Code Lattice Architecture (Pure SVG & CSS) */}
      <svg
        className="w-full h-full absolute inset-0 opacity-80"
        viewBox="0 0 1200 800"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="exp-grad-teal" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#00C2B8" />
            <stop offset="100%" stopColor="#008C87" />
          </linearGradient>
          <linearGradient id="exp-line-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#008C87" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#00C2B8" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.1" />
          </linearGradient>
        </defs>

        {/* 3D Network Coordinate Nodes */}
        <g className="animate-cube-float" style={{ transformOrigin: '600px 400px' }}>
          {/* Connection Lines */}
          <line x1="600" y1="400" x2="450" y2="300" stroke="url(#exp-line-grad)" strokeWidth="1.5" />
          <line x1="600" y1="400" x2="750" y2="300" stroke="url(#exp-line-grad)" strokeWidth="1.5" />
          <line x1="600" y1="400" x2="600" y2="550" stroke="url(#exp-line-grad)" strokeWidth="1.5" />
          <line x1="450" y1="300" x2="350" y2="420" stroke="url(#exp-line-grad)" strokeWidth="1.2" strokeDasharray="4 4" />
          <line x1="750" y1="300" x2="850" y2="420" stroke="url(#exp-line-grad)" strokeWidth="1.2" strokeDasharray="4 4" />
          <line x1="600" y1="550" x2="450" y2="620" stroke="url(#exp-line-grad)" strokeWidth="1.2" />
          <line x1="600" y1="550" x2="750" y2="620" stroke="url(#exp-line-grad)" strokeWidth="1.2" />

          {/* Central Cube Prism */}
          <path d="M600 340 L650 370 L650 430 L600 460 L550 430 L550 370 Z" fill="url(#exp-grad-teal)" fillOpacity="0.35" stroke="#00C2B8" strokeWidth="1.5" />
          <line x1="600" y1="400" x2="600" y2="460" stroke="#5EEAD4" strokeWidth="1.5" />
          <line x1="600" y1="400" x2="550" y2="370" stroke="#5EEAD4" strokeWidth="1.5" />
          <line x1="600" y1="400" x2="650" y2="370" stroke="#5EEAD4" strokeWidth="1.5" />

          {/* Glowing Satellite Nodes */}
          <circle cx="600" cy="400" r="4" fill="#FFFFFF" />
          <circle cx="450" cy="300" r="5" fill="#38BDF8" className="animate-pulse" />
          <circle cx="750" cy="300" r="5" fill="#00C2B8" className="animate-pulse" />
          <circle cx="600" cy="550" r="6" fill="#14B8A6" />
          <circle cx="350" cy="420" r="4" fill="#38BDF8" opacity="0.8" />
          <circle cx="850" cy="420" r="4" fill="#008C87" opacity="0.8" />
          <circle cx="450" cy="620" r="3.5" fill="#5EEAD4" />
          <circle cx="750" cy="620" r="3.5" fill="#5EEAD4" />
        </g>
      </svg>
    </div>
  );
});

ExperienceCanvas.displayName = "ExperienceCanvas";
export default ExperienceCanvas;
