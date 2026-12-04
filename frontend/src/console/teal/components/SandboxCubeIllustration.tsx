import React from 'react';
import { Code2, GitFork, ShieldAlert, Sparkles } from 'lucide-react';

interface SandboxCubeIllustrationProps {
  size?: number;
  className?: string;
  withFloatingShield?: boolean;
  isScanning?: boolean;
  variant?: 'hero' | 'chamber';
  withFeatureCards?: boolean;
}

export const SandboxCubeIllustration: React.FC<SandboxCubeIllustrationProps> = ({
  size = 380,
  className = '',
  withFloatingShield = true,
  isScanning = false,
  variant = 'hero',
  withFeatureCards = true,
}) => {
  if (variant === 'chamber') {
    // 50% larger radar visualization, tightly cropped viewBox
    return (
      <div
        className={`relative inline-flex items-center justify-center select-none ${className}`}
        style={{ width: size, height: size * 0.95 }}
      >
        <svg
          viewBox="15 15 210 200"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full"
        >
          <defs>
            <radialGradient id="chamber-center-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00C2B8" stopOpacity="0.32" />
              <stop offset="50%" stopColor="#008C87" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#008C87" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="chamber-cube-top" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="40%" stopColor="#00E5D8" />
              <stop offset="100%" stopColor="#008C87" />
            </linearGradient>
            <linearGradient id="chamber-cube-left" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00B5AC" />
              <stop offset="100%" stopColor="#00605D" />
            </linearGradient>
            <linearGradient id="chamber-cube-right" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#007A76" />
              <stop offset="100%" stopColor="#09383E" />
            </linearGradient>
          </defs>

          {/* Central Radial Energy Glow */}
          <circle cx="120" cy="115" r="95" fill="url(#chamber-center-glow)" />

          {/* 4 Concentric Radar Rings Matching Reference */}
          <circle cx="120" cy="115" r="92" stroke="#008C87" strokeWidth="1.2" strokeDasharray="3 4" strokeOpacity="0.40" />
          <circle cx="120" cy="115" r="74" stroke="#00C2B8" strokeWidth="1.5" strokeOpacity="0.55" />
          <circle cx="120" cy="115" r="54" stroke="#008C87" strokeWidth="1.2" strokeDasharray="2 3" strokeOpacity="0.35" />
          <circle cx="120" cy="115" r="38" stroke="#2DD4BF" strokeWidth="1.4" strokeOpacity="0.60" />

          {/* Orbital Indicator Dots on Rings */}
          <circle cx="120" cy="23" r="3.5" fill="#00C2B8" />
          <circle cx="120" cy="23" r="7" fill="#00C2B8" fillOpacity="0.25" />
          <circle cx="194" cy="115" r="3" fill="#2DD4BF" />
          <circle cx="46" cy="115" r="3" fill="#008C87" />
          <circle cx="158" cy="153" r="2.5" fill="#5EEAD4" />
          <circle cx="82" cy="77" r="2.5" fill="#2DD4BF" />

          {/* Center Isometric Network Cube */}
          <g transform="translate(0, 0)">
            {/* Top Face */}
            <path
              d="M120 78 L152 96 L120 114 L88 96 Z"
              fill="url(#chamber-cube-top)"
              stroke="#7DD3FC"
              strokeWidth="1.2"
            />
            {/* Left Face with Network Node Lines */}
            <path
              d="M88 96 L120 114 L120 152 L88 134 Z"
              fill="url(#chamber-cube-left)"
              stroke="#00E5D8"
              strokeWidth="1"
            />
            {/* Right Face with Network Node Lines */}
            <path
              d="M120 114 L152 96 L152 134 L120 152 Z"
              fill="url(#chamber-cube-right)"
              stroke="#00C2B8"
              strokeWidth="1"
            />

            {/* Network Nodes on Cube */}
            <circle cx="104" cy="112" r="3" fill="#FFFFFF" />
            <circle cx="98" cy="126" r="2.5" fill="#5EEAD4" />
            <circle cx="114" cy="136" r="3" fill="#FFFFFF" />
            <line x1="104" y1="112" x2="98" y2="126" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.9" />
            <line x1="98" y1="126" x2="114" y2="136" stroke="#5EEAD4" strokeWidth="1.2" strokeOpacity="0.8" />

            <circle cx="136" cy="112" r="3" fill="#FFFFFF" />
            <circle cx="142" cy="126" r="2.5" fill="#5EEAD4" />
            <circle cx="126" cy="136" r="3" fill="#FFFFFF" />
            <line x1="136" y1="112" x2="142" y2="126" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.9" />
            <line x1="142" y1="126" x2="126" y2="136" stroke="#5EEAD4" strokeWidth="1.2" strokeOpacity="0.8" />

            {/* Center Top Dot */}
            <circle cx="120" cy="96" r="3.5" fill="#FFFFFF" />
            <circle cx="120" cy="96" r="7" fill="#38BDF8" fillOpacity="0.35" />
          </g>
        </svg>
      </div>
    );
  }

  // Hero Variant: Large 3D Glass Sandbox Cube with 4 Floating Feature Cards & Curved Connections
  return (
    <div
      className={`relative inline-flex items-center justify-center select-none w-full max-w-[440px] h-[270px] ${className}`}
    >
      {/* 1. Curved SVG Connection Lines with Animated Traveling Pulses */}
      {withFeatureCards && (
        <svg
          viewBox="0 0 440 270"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="absolute inset-0 w-full h-full pointer-events-none z-0"
        >
          <defs>
            <linearGradient id="conn-line-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00C2B8" stopOpacity="0.25" />
              <stop offset="50%" stopColor="#008C87" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#00C2B8" stopOpacity="0.25" />
            </linearGradient>
          </defs>

          {/* Top-Left: Code Analysis -> Center Cube */}
          <path
            id="conn-path-tl"
            d="M 115 36 C 145 44, 168 70, 185 105"
            stroke="url(#conn-line-grad)"
            strokeWidth="1.5"
            strokeDasharray="3 4"
          />
          <circle r="3" fill="#00C2B8">
            <animateMotion dur="2.4s" repeatCount="indefinite" path="M 115 36 C 145 44, 168 70, 185 105" />
          </circle>
          <circle r="6" fill="#00C2B8" fillOpacity="0.25">
            <animateMotion dur="2.4s" repeatCount="indefinite" path="M 115 36 C 145 44, 168 70, 185 105" />
          </circle>

          {/* Bottom-Left: Architecture -> Center Cube */}
          <path
            id="conn-path-bl"
            d="M 115 234 C 145 226, 168 200, 185 175"
            stroke="url(#conn-line-grad)"
            strokeWidth="1.5"
            strokeDasharray="3 4"
          />
          <circle r="3" fill="#00C2B8">
            <animateMotion dur="2.8s" repeatCount="indefinite" path="M 115 234 C 145 226, 168 200, 185 175" />
          </circle>
          <circle r="6" fill="#00C2B8" fillOpacity="0.25">
            <animateMotion dur="2.8s" repeatCount="indefinite" path="M 115 234 C 145 226, 168 200, 185 175" />
          </circle>

          {/* Top-Right: Bug Detection -> Center Cube */}
          <path
            id="conn-path-tr"
            d="M 325 36 C 295 44, 272 70, 255 105"
            stroke="url(#conn-line-grad)"
            strokeWidth="1.5"
            strokeDasharray="3 4"
          />
          <circle r="3" fill="#00C2B8">
            <animateMotion dur="2.6s" repeatCount="indefinite" path="M 325 36 C 295 44, 272 70, 255 105" />
          </circle>
          <circle r="6" fill="#00C2B8" fillOpacity="0.25">
            <animateMotion dur="2.6s" repeatCount="indefinite" path="M 325 36 C 295 44, 272 70, 255 105" />
          </circle>

          {/* Bottom-Right: Auto Repair -> Center Cube */}
          <path
            id="conn-path-br"
            d="M 325 234 C 295 226, 272 200, 255 175"
            stroke="url(#conn-line-grad)"
            strokeWidth="1.5"
            strokeDasharray="3 4"
          />
          <circle r="3" fill="#00C2B8">
            <animateMotion dur="3.0s" repeatCount="indefinite" path="M 325 234 C 295 226, 272 200, 255 175" />
          </circle>
          <circle r="6" fill="#00C2B8" fillOpacity="0.25">
            <animateMotion dur="3.0s" repeatCount="indefinite" path="M 325 234 C 295 226, 272 200, 255 175" />
          </circle>
        </svg>
      )}

      {/* 2. Four Floating Feature Cards Surrounding the Central Cube */}
      {withFeatureCards && (
        <>
          {/* Top-Left Card: Code Analysis */}
          <div className="absolute left-0 top-3 z-20 hero-floating-card hero-float-1">
            <div className="w-6 h-6 rounded-md bg-[#E6F5F3] text-[#008C87] flex items-center justify-center border border-[#008C87]/20 flex-shrink-0">
              <Code2 className="w-3.5 h-3.5 stroke-[2.2]" />
            </div>
            <div className="flex flex-col text-left pr-1">
              <span className="text-[11px] font-bold text-[#102033] leading-tight">Code Analysis</span>
              <span className="text-[9px] text-[#526477] font-medium leading-tight">AST • Dependencies</span>
            </div>
          </div>

          {/* Bottom-Left Card: Architecture */}
          <div className="absolute left-0 bottom-4 z-20 hero-floating-card hero-float-2">
            <div className="w-6 h-6 rounded-md bg-[#E6F5F3] text-[#008C87] flex items-center justify-center border border-[#008C87]/20 flex-shrink-0">
              <GitFork className="w-3.5 h-3.5 stroke-[2.2]" />
            </div>
            <div className="flex flex-col text-left pr-1">
              <span className="text-[11px] font-bold text-[#102033] leading-tight">Architecture</span>
              <span className="text-[9px] text-[#526477] font-medium leading-tight">Modules • Services</span>
            </div>
          </div>

          {/* Top-Right Card: Bug Detection */}
          <div className="absolute right-0 top-3 z-20 hero-floating-card hero-float-3">
            <div className="w-6 h-6 rounded-md bg-[#E6F5F3] text-[#008C87] flex items-center justify-center border border-[#008C87]/20 flex-shrink-0">
              <ShieldAlert className="w-3.5 h-3.5 stroke-[2.2]" />
            </div>
            <div className="flex flex-col text-left pr-1">
              <span className="text-[11px] font-bold text-[#102033] leading-tight">Bug Detection</span>
              <span className="text-[9px] text-[#526477] font-medium leading-tight">Issues • Risks</span>
            </div>
          </div>

          {/* Bottom-Right Card: Auto Repair */}
          <div className="absolute right-0 bottom-4 z-20 hero-floating-card hero-float-4">
            <div className="w-6 h-6 rounded-md bg-[#E6F5F3] text-[#008C87] flex items-center justify-center border border-[#008C87]/20 flex-shrink-0">
              <Sparkles className="w-3.5 h-3.5 stroke-[2.2]" />
            </div>
            <div className="flex flex-col text-left pr-1">
              <span className="text-[11px] font-bold text-[#102033] leading-tight">Auto Repair</span>
              <span className="text-[9px] text-[#526477] font-medium leading-tight">Patches • Verify</span>
            </div>
          </div>
        </>
      )}

      {/* 3. Central 3D Glass Sandbox Cube on Elevated Plinth with Shield & Orbital Rings */}
      <div className="relative z-10 w-[240px] h-[230px] flex items-center justify-center hero-float-cube">
        <svg
          viewBox="50 50 280 260"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full filter drop-shadow-[0_16px_36px_rgba(0,140,135,0.22)]"
        >
          <defs>
            {/* Ambient Lighting Gradients */}
            <radialGradient id="hero-back-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00C2B8" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#008C87" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#008C87" stopOpacity="0" />
            </radialGradient>

            {/* Gradients for Inner Code Cube */}
            <linearGradient id="hero-cube-top" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="35%" stopColor="#00E5D8" />
              <stop offset="100%" stopColor="#008C87" />
            </linearGradient>

            <linearGradient id="hero-cube-left" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00B5AC" />
              <stop offset="100%" stopColor="#005B58" />
            </linearGradient>

            <linearGradient id="hero-cube-right" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#007A76" />
              <stop offset="100%" stopColor="#083036" />
            </linearGradient>

            {/* Glass Showcase Gradients */}
            <linearGradient id="hero-glass-top" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E0F7F6" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#B2EBF2" stopOpacity="0.50" />
            </linearGradient>

            <linearGradient id="hero-glass-left" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E0F7F6" stopOpacity="0.58" />
              <stop offset="45%" stopColor="#80DEEA" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#008C87" stopOpacity="0.45" />
            </linearGradient>

            <linearGradient id="hero-glass-right" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#B2EBF2" stopOpacity="0.50" />
              <stop offset="100%" stopColor="#006B68" stopOpacity="0.38" />
            </linearGradient>

            {/* Elevated Platform Plinth */}
            <linearGradient id="hero-plinth-top" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#D4F1EE" />
            </linearGradient>

            <linearGradient id="hero-plinth-rim" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#00C2B8" />
              <stop offset="100%" stopColor="#004D4A" />
            </linearGradient>

            {/* Floating Shield Gradient */}
            <linearGradient id="hero-shield-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#22C55E" />
              <stop offset="50%" stopColor="#008C87" />
              <stop offset="100%" stopColor="#004D4A" />
            </linearGradient>

            {/* Laser Scanline Beam */}
            <linearGradient id="hero-laser-beam" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#00C2B8" stopOpacity="0" />
              <stop offset="50%" stopColor="#2DD4BF" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#00C2B8" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Ambient Back Glow Orb */}
          <circle cx="190" cy="180" r="130" fill="url(#hero-back-glow)" />

          {/* Delicate Orbital Energy Rings around Chamber */}
          <ellipse cx="190" cy="185" rx="135" ry="50" stroke="#00C2B8" strokeWidth="1.2" strokeDasharray="4 6" strokeOpacity="0.45" />
          <ellipse cx="190" cy="183" rx="110" ry="38" stroke="#008C87" strokeWidth="1.4" strokeOpacity="0.30" />
          <circle cx="58" cy="182" r="3.5" fill="#2DD4BF" />
          <circle cx="322" cy="188" r="3" fill="#00C2B8" />

          {/* Ambient Pedestal Cast Shadows */}
          <ellipse cx="190" cy="285" rx="105" ry="26" fill="#0C2233" fillOpacity="0.14" />
          <ellipse cx="190" cy="283" rx="85" ry="20" fill="#008C87" fillOpacity="0.20" />

          {/* 1. Multi-tiered Elevated Plinth Pedestal */}
          {/* Tier 1 Base Rim */}
          <path
            d="M80 270 L190 302 L300 270 L300 284 L190 316 L80 284 Z"
            fill="url(#hero-plinth-rim)"
          />
          {/* Tier 1 Surface */}
          <path
            d="M80 270 L190 238 L300 270 L190 302 Z"
            fill="url(#hero-plinth-top)"
            stroke="#C2E6E2"
            strokeWidth="1.5"
          />

          {/* Tier 2 Step Inset */}
          <path
            d="M102 270 L190 245 L278 270 L190 295 Z"
            fill="#D6F2EF"
            stroke="#008C87"
            strokeWidth="1.2"
            strokeOpacity="0.45"
          />

          {/* 2. Glass Showcase Rear Faces & Interior Chamber Floor */}
          <path
            d="M118 262 L190 242 L262 262 L190 282 Z"
            fill="#008C87"
            fillOpacity="0.30"
          />
          <path
            d="M118 106 L190 85 L190 242 L118 262 Z"
            fill="url(#hero-glass-left)"
            fillOpacity="0.38"
          />
          <path
            d="M190 85 L262 106 L262 262 L190 242 Z"
            fill="url(#hero-glass-right)"
            fillOpacity="0.28"
          />

          {/* 3. Glowing Inner Code Cube with Detailed Textures */}
          <g style={{ transformOrigin: '190px 190px' }}>
            {/* Ambient Cube Ground Glow */}
            <ellipse cx="190" cy="198" rx="46" ry="18" fill="#00C2B8" fillOpacity="0.40" filter="blur(8px)" />

            {/* Cube Left Face (Code Face) */}
            <path
              d="M144 170 L190 195 L190 250 L144 225 Z"
              fill="url(#hero-cube-left)"
              stroke="#00E5D8"
              strokeWidth="1"
            />

            {/* Cube Right Face */}
            <path
              d="M190 195 L236 170 L236 225 L190 250 Z"
              fill="url(#hero-cube-right)"
              stroke="#00C2B8"
              strokeWidth="1"
            />

            {/* Cube Top Face */}
            <path
              d="M144 170 L190 145 L236 170 L190 195 Z"
              fill="url(#hero-cube-top)"
              stroke="#7DD3FC"
              strokeWidth="1.2"
            />

            {/* Code Icon </> on Left Face */}
            <g transform="translate(154, 190) skewY(28) scale(1.15)">
              <text
                x="0"
                y="10"
                fill="#FFFFFF"
                fontFamily="'JetBrains Mono', monospace"
                fontWeight="bold"
                fontSize="16"
                letterSpacing="-0.5"
              >
                &lt;/&gt;
              </text>
            </g>

            {/* Cube Node Connectors on Right Face */}
            <circle cx="212" cy="205" r="3.5" fill="#5EEAD4" />
            <circle cx="226" cy="190" r="3" fill="#5EEAD4" />
            <circle cx="202" cy="225" r="3" fill="#FFFFFF" />
            <line x1="212" y1="205" x2="226" y2="190" stroke="#5EEAD4" strokeWidth="1.4" opacity="0.9" />
            <line x1="212" y1="205" x2="202" y2="225" stroke="#5EEAD4" strokeWidth="1.4" opacity="0.9" />
          </g>

          {/* 4. Active Scanline Beam when isScanning is true */}
          {isScanning && (
            <g>
              <line x1="120" y1="155" x2="260" y2="155" stroke="url(#hero-laser-beam)" strokeWidth="3" />
              <ellipse cx="190" cy="155" rx="46" ry="4" fill="#2DD4BF" fillOpacity="0.5" filter="blur(4px)" />
            </g>
          )}

          {/* 5. Glass Showcase Front Faces & Beveled Corner Wireframe */}
          <path
            d="M118 106 L190 127 L190 282 L118 262 Z"
            fill="url(#hero-glass-left)"
            stroke="#5EEAD4"
            strokeWidth="1.6"
            strokeOpacity="0.88"
          />
          <path
            d="M190 127 L262 106 L262 262 L190 282 Z"
            fill="url(#hero-glass-right)"
            stroke="#2DD4BF"
            strokeWidth="1.6"
            strokeOpacity="0.88"
          />
          <path
            d="M118 106 L190 85 L262 106 L190 127 Z"
            fill="url(#hero-glass-top)"
            stroke="#A5F3FC"
            strokeWidth="1.8"
            strokeOpacity="0.95"
          />

          {/* Glass Specular Glare Highlights */}
          <path
            d="M126 120 L182 135"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.90"
          />
          <path
            d="M124 130 L146 136"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeOpacity="0.65"
          />

          {/* 6. Floating Green/Teal Security Shield Badge */}
          {withFloatingShield && (
            <g
              transform="translate(244, 86)"
              className="filter drop-shadow-[0_6px_14px_rgba(0,140,135,0.45)]"
            >
              {/* Outer Shield Ambient Glow */}
              <circle cx="24" cy="26" r="22" fill="#22C55E" fillOpacity="0.25" filter="blur(6px)" />

              {/* Shield Body */}
              <path
                d="M24 4 L42 12 C42 28, 33 40, 24 45 C15 40, 6 28, 6 12 Z"
                fill="url(#hero-shield-grad)"
                stroke="#A5F3FC"
                strokeWidth="2"
              />

              {/* Inner Shield Crisp White Checkmark */}
              <path
                d="M17 24 L22 29 L32 18"
                stroke="#FFFFFF"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};

export default SandboxCubeIllustration;
