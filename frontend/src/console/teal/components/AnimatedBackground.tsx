import React, { memo } from 'react';

/**
 * StaticDashboardBackground
 * 
 * High-fidelity, static ambient background matching Image 1:
 * - Soft cyan gradients (#F5F9FB base with cyan ambient lighting)
 * - Flowing organic layered teal & cyan wave shapes across the bottom
 * - Crisp thin white and cyan contour lines
 * - Subtle coordinate dot matrix
 * - Static SVG vectors (no WebGL, no live animations)
 */
export const AnimatedBackground: React.FC = memo(() => {
  return (
    <div
      aria-hidden="true"
      className="animated-background absolute inset-0 w-full h-full pointer-events-none overflow-hidden select-none z-0"
      style={{
        background: 'linear-gradient(135deg, #F5F9FB 0%, #EDF7F8 50%, #F5F9FB 100%)',
      }}
    >
      {/* Coordinate Dot Grid Matrix */}
      <div
        className="absolute inset-0 opacity-[0.035]"
        style={{
          backgroundImage: 'radial-gradient(#008C87 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Top-Right Ambient Cyan Glow & Curved Wave Accent */}
      <div
        className="absolute -top-32 -right-32 w-[620px] h-[620px] rounded-full pointer-events-none opacity-[0.14]"
        style={{
          background: 'radial-gradient(circle, #00C2B8 0%, #00C2B8 5%, transparent 70%)',
        }}
      />
      <svg
        className="absolute top-0 right-0 w-[420px] h-[220px] opacity-[0.18] pointer-events-none"
        viewBox="0 0 420 220"
        fill="none"
      >
        <path
          d="M 420,0 C 320,60 220,130 140,220"
          stroke="#00C2B8"
          strokeWidth="1.5"
          strokeDasharray="4 6"
        />
        <path
          d="M 420,40 C 340,90 260,150 180,220"
          stroke="#008C87"
          strokeWidth="1.2"
        />
      </svg>

      {/* Bottom-Left Ambient Soft Glow (Seamlessly matching sidebar bottom) */}
      <div
        className="absolute -bottom-40 -left-40 w-[680px] h-[680px] rounded-full pointer-events-none opacity-[0.18]"
        style={{
          background: 'radial-gradient(circle, #00C2B8 0%, #00C2B8 5%, transparent 70%)',
        }}
      />

      {/* Organic Layered Translucent Waves at Bottom Matching Image 1 */}
      <svg
        className="absolute bottom-0 left-0 w-full h-[38vh] min-h-[260px] max-h-[360px] pointer-events-none"
        viewBox="0 0 1440 320"
        fill="none"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="main-wave-deep-teal" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#008C87" stopOpacity="0.25" />
            <stop offset="35%" stopColor="#00A8A0" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#00C2B8" stopOpacity="0.04" />
          </linearGradient>

          <linearGradient id="main-wave-soft-cyan" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#00C2B8" stopOpacity="0.20" />
            <stop offset="55%" stopColor="#2DD4BF" stopOpacity="0.10" />
            <stop offset="100%" stopColor="#14B8A6" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Primary Translucent Wave Crest */}
        <path
          d="M-40 210 C 180 130, 420 270, 720 170 C 1020 70, 1260 210, 1480 150 L 1480 320 L -40 320 Z"
          fill="url(#main-wave-deep-teal)"
        />

        {/* Secondary Delicate Wave Layer */}
        <path
          d="M-40 245 C 220 170, 480 290, 780 200 C 1080 110, 1300 230, 1480 180 L 1480 320 L -40 320 Z"
          fill="url(#main-wave-soft-cyan)"
        />

        {/* Thin Decorative Contour Lines Matching Reference */}
        <path
          d="M-40 190 C 180 110, 420 250, 720 150 C 1020 50, 1260 190, 1480 130"
          stroke="#008C87"
          strokeWidth="1.5"
          strokeOpacity="0.50"
          strokeDasharray="4 6"
        />
        <path
          d="M-40 210 C 180 130, 420 270, 720 170 C 1020 70, 1260 210, 1480 150"
          stroke="#00E5D8"
          strokeWidth="1.8"
          strokeOpacity="0.65"
        />
        <path
          d="M-40 228 C 190 148, 430 288, 730 188 C 1030 88, 1270 228, 1480 168"
          stroke="#FFFFFF"
          strokeWidth="1.4"
          strokeOpacity="0.60"
        />
        <path
          d="M-40 255 C 230 180, 490 300, 790 210 C 1090 120, 1310 240, 1480 190"
          stroke="#2DD4BF"
          strokeWidth="1.2"
          strokeOpacity="0.45"
        />
      </svg>
    </div>
  );
});

AnimatedBackground.displayName = 'AnimatedBackground';
export default AnimatedBackground;
