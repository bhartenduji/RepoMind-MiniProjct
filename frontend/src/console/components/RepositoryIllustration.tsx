import { GitBranch } from 'lucide-react';

/** A code window and its revision, drawn in the same plane as the reference. */
export function RepositoryIllustration() {
  return (
    <svg className="repository-illustration" viewBox="0 0 560 340" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="editor-paper" x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="var(--ui-paper)" /><stop offset="1" stopColor="var(--ui-paper-edge)" />
        </linearGradient>
        <linearGradient id="editor-face" x2="1" y2="1">
          <stop stopColor="var(--ui-editor)" /><stop offset="1" stopColor="var(--ui-editor-base)" />
        </linearGradient>
        <filter id="editor-shadow" x="-25%" y="-25%" width="165%" height="170%">
          <feDropShadow dx="5" dy="10" stdDeviation="8" floodColor="#623c23" floodOpacity=".15" />
        </filter>
      </defs>
      <g transform="translate(69 18) skewY(8)" filter="url(#editor-shadow)">
        <rect x="110" y="0" width="252" height="204" rx="13" fill="url(#editor-paper)" />
        <rect x="76" y="16" width="260" height="209" rx="13" fill="var(--ui-paper-front)" stroke="var(--plot-outline, #e8cbb2)" strokeWidth=".7" />
        <rect y="64" width="310" height="201" rx="15" fill="url(#editor-face)" />
        <path d="M15 64h280q15 0 15 15v36H0V79q0-15 15-15Z" fill="var(--ui-editor-head)" />
        {[['#ee742c',23],['#f6ac51',46],['#edc47a',69]].map(([fill,cx]) =>
          <circle key={cx} cx={cx} cy="89" r="6.6" fill={String(fill)} />)}
        <g fill="none" strokeLinecap="round" strokeWidth="7">
          <path d="M31 140h163" stroke="var(--plot-amber, #b66431)" /><path d="M197 140h53" stroke="#765c4b"/>
          <path d="M31 160h10m-10 20h10m-10 20h10" stroke="#b39b88"/>
          <path d="M56 160h77m-77 20h103m-103 20h67m-94 20h59" stroke="var(--plot-peach, #be6d3c)"/>
          <path d="M165 180h32" stroke="#866b57"/>
        </g>
        <rect x="217" y="188" width="160" height="83" rx="13" fill="var(--ui-revision)" stroke="#ead3bf"/>
        <GitBranch x="232" y="208" width="36" height="36" color="#d85b1c" strokeWidth="1.8"/>
        <path d="M282 218h72m-72 20h48" stroke="var(--ui-revision-line)" strokeWidth="7" strokeLinecap="round"/>
      </g>
    </svg>
  );
}
