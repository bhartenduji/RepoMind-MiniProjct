import { darkDiagramPalette } from '../../diagramPalette';
import { useWorkspaceTheme } from '../../useWorkspaceTheme';
import React, { useEffect, useRef, useState } from 'react';
import mermaid from 'mermaid';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Copy,
  Check,
  Download,
  Maximize2,
  Minimize2,
  FileCode,
  Eye,
  BookOpen,
  HelpCircle,
  X
} from 'lucide-react';

export interface LegendItem {
  symbol: string;
  name: string;
  description: string;
  badgeClass?: string;
}

export interface DiagramLegendSpec {
  type: string;
  title: string;
  items: LegendItem[];
}

export interface MermaidViewerProps {
  chart: string;
  className?: string;
  title?: string;
  customLegend?: DiagramLegendSpec;
  defaultShowLegend?: boolean;
}

let initializedForDark: boolean | undefined;

function ensureMermaidInit(dark: boolean) {
  if (initializedForDark === dark) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: dark ? 'base' : 'dark',
    themeVariables: dark ? darkDiagramPalette() : {
      darkMode: true,
      background: '#07090e',
      primaryColor: '#101726',
      primaryTextColor: '#f8fafc',
      primaryBorderColor: '#38bdf8',
      lineColor: '#64748b',
      secondaryColor: '#1e293b',
      tertiaryColor: '#0b0f19',
      fontSize: '13px',
      clusterBkg: '#0b0f19',
      clusterBorder: '#1e293b',
      nodeBorder: '#38bdf8',
      defaultLinkColor: '#f59e0b',
      titleColor: '#f8fafc',
      edgeLabelBackground: '#0c0f17',
    },
    securityLevel: 'loose',
  });
  initializedForDark = dark;
}

export function sanitizeMermaidChart(chartText: string): string {
  if (!chartText) return '';
  const lines = chartText.split('\n');
  const sanitized = lines.map((line, idx) => {
    if (idx === 0) return line; // Header like graph TD
    // Replace reserved keyword node identifiers like `graph["..."]` or `subgraph["..."]` or `end["..."]`
    return line.replace(/^\s*(graph|subgraph|end|style|click)\s*(\[|\(|\{|\>)/, (match, word, bracket) => {
      return `  node_${word}${bracket}`;
    });
  });
  return sanitized.join('\n');
}

export function detectDiagramLegend(chartText: string): DiagramLegendSpec {
  const trimmed = chartText.trim();

  if (trimmed.startsWith('erDiagram')) {
    return {
      type: 'ER',
      title: 'ER Notation',
      items: [
        {
          symbol: 'PK',
          name: 'Primary Key',
          description: 'Unique immutable identifier guaranteeing row identity.',
          badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 font-bold',
        },
        {
          symbol: 'FK',
          name: 'Foreign Key',
          description: 'Referential integrity constraint pointing to a Primary Key.',
          badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 font-bold',
        },
        {
          symbol: '||--o{',
          name: 'One-to-Many (1:N)',
          description: 'Parent record relates to zero, one, or multiple child rows.',
          badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
        },
        {
          symbol: '||--||',
          name: 'One-to-One (1:1)',
          description: 'Strict 1-to-1 mapping. Exactly one child record per parent row.',
          badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        },
        {
          symbol: '}o--o{',
          name: 'Many-to-Many (N:M)',
          description: 'Associative link through an intermediary junction table.',
          badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
        },
      ],
    };
  }

  if (trimmed.startsWith('sequenceDiagram')) {
    return {
      type: 'Sequence',
      title: 'Sequence Flow',
      items: [
        {
          symbol: '->>',
          name: 'Sync Call',
          description: 'Caller invokes endpoint or method and blocks awaiting response.',
          badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
        },
        {
          symbol: '-->>',
          name: 'Response',
          description: 'Computed payload or status code returned back to the caller.',
          badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        },
        {
          symbol: '-x',
          name: 'Async Event',
          description: 'Non-blocking event dispatch to background worker or message queue.',
          badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        },
        {
          symbol: 'activate',
          name: 'Lifeline',
          description: 'Active CPU processing window for the designated service.',
          badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
        },
      ],
    };
  }

  // Default: Architecture / Flowchart / Dependencies
  return {
    type: 'Architecture',
    title: 'Component Flow',
    items: [
      {
        symbol: '[ Service ]',
        name: 'Service / Package',
        description: 'Core application package, module, or business logic handler.',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      },
      {
        symbol: '[( DB )]',
        name: 'Datastore',
        description: 'Persistent database (SQLite/PostgreSQL), vector index, or cache.',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
      },
      {
        symbol: '-->',
        name: 'Direct Call',
        description: 'Direct code import or synchronous downstream invocation.',
        badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      },
      {
        symbol: '-.->',
        name: 'Loose Link',
        description: 'Event listener, interface abstraction, or optional reference.',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
      },
    ],
  };
}

export const MermaidViewer: React.FC<MermaidViewerProps> = ({
  chart,
  className = '',
  title,
  customLegend,
  defaultShowLegend = false,
}) => {
  const [dark] = useWorkspaceTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const [svgContent, setSvgContent] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const [copied, setCopied] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [showLegend, setShowLegend] = useState(defaultShowLegend);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const legend = customLegend || (chart ? detectDiagramLegend(chart) : null);

  useEffect(() => {
    let isMounted = true;
    const cleanChart = sanitizeMermaidChart(chart.trim());

    if (!cleanChart) {
      setSvgContent('');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });

    try {
      ensureMermaidInit(dark);
      const id = `mermaid-${Math.random().toString(36).substring(2, 9)}`;
      mermaid
        .render(id, cleanChart)
        .then(({ svg }) => {
          if (isMounted) {
            const scalableSvg = svg.replace(/max-width:\s*[\d.]+px;?/gi, '');
            setSvgContent(scalableSvg);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (isMounted) {
            console.warn('Mermaid rendering notice:', err);
            setError('Could not render interactive diagram. Displaying raw specification below.');
            setLoading(false);
          }
        });
    } catch (err: any) {
      if (isMounted) {
        setError(err.message || 'Failed to render diagram');
        setLoading(false);
      }
    }

    return () => {
      isMounted = false;
    };
  }, [chart, dark]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(chart);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSVG = () => {
    if (!svgContent) return;
    const blob = new Blob([svgContent], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${title ? title.toLowerCase().replace(/\s+/g, '-') : 'diagram'}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderContent = (fullscreen = false) => (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className={`p-6 overflow-auto graph-scrollbar flex items-center justify-center bg-[#07090e] relative select-none ${
        fullscreen ? 'flex-1 min-h-0' : 'min-h-[460px] max-h-[760px]'
      } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
    >
      {loading ? (
        <div className="flex items-center space-x-2 text-xs text-slate-400 py-12">
          <div className="w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span>Generating diagram...</span>
        </div>
      ) : error ? (
        <div className="w-full space-y-3">
          <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-xl text-xs font-mono">
            {error}
          </div>
          <pre className="p-4 bg-[#0b0f19] border border-[#1e2638] rounded-xl font-mono text-xs text-slate-300 overflow-x-auto whitespace-pre">
            {chart}
          </pre>
        </div>
      ) : showRaw ? (
        <pre className="w-full p-4 bg-[#0b0f19] border border-[#1e2638] rounded-xl font-mono text-xs text-slate-300 overflow-x-auto whitespace-pre">
          {chart}
        </pre>
      ) : svgContent ? (
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 0.12s ease-out',
          }}
          className="flex items-center justify-center p-6 [&>svg]:min-w-[650px] transition-transform"
          dangerouslySetInnerHTML={{ __html: svgContent }}
        />
      ) : (
        <div className="text-center text-xs text-slate-400 py-6 font-mono">No diagram specification available.</div>
      )}
    </div>
  );

  // Compact Single-Line Horizontal Legend Strip
  const renderCompactLegendStrip = () => {
    if (!legend) return null;
    return (
      <div className="border-b border-[#1b2336] bg-[#0a0e17] px-3 py-1.5 flex items-center justify-between gap-3 text-xs overflow-x-auto whitespace-nowrap font-mono">
        <div className="flex items-center space-x-2 shrink-0">
          <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-300">Legend:</span>
        </div>

        <div className="flex items-center space-x-2 overflow-x-auto py-0.5 flex-1">
          {legend.items.map((item, idx) => (
            <div
              key={idx}
              className="inline-flex items-center space-x-1.5 px-2 py-0.5 rounded-lg bg-[#101624] border border-[#1e2638] shrink-0 cursor-help transition hover:border-amber-500/40"
              title={`${item.name}: ${item.description}`}
            >
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-mono shrink-0 border ${
                  item.badgeClass || 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {item.symbol}
              </span>
              <span className="text-xs text-slate-300 font-medium">{item.name}</span>
            </div>
          ))}
        </div>

        <button
          onClick={() => setShowLegend(false)}
          className="text-slate-400 hover:text-white p-0.5 rounded shrink-0"
          title="Dismiss Legend"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  };

  return (
    <>
      <div className={`rounded-2xl border border-[#1b2336] bg-[#090c13] overflow-hidden flex flex-col shadow-lg ${className}`}>
        {/* Diagram Toolbar */}
        <div className="px-4 py-2.5 border-b border-[#1b2336] bg-[#07090e] flex items-center justify-between text-xs text-slate-400 font-mono">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-white">{title || 'Architecture Diagram'}</span>
            {chart && (
              <span className="text-[11px] font-mono text-amber-400/80">
                ({chart.split('\n').length} elements)
              </span>
            )}
          </div>

          <div className="flex items-center space-x-1.5">
            {/* Legend Toggle */}
            {legend && (
              <button
                onClick={() => setShowLegend(!showLegend)}
                className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                  showLegend
                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 border border-transparent'
                }`}
                title="Toggle Compact Legend Strip"
              >
                <HelpCircle className="w-3.5 h-3.5 text-indigo-600" />
                <span>Legend</span>
              </button>
            )}

            <div className="h-3 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

            {/* View Raw / Visual Toggle */}
            <button
              onClick={() => setShowRaw(!showRaw)}
              className={`p-1.5 rounded-lg transition ${
                showRaw ? 'bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500'
              }`}
              title={showRaw ? 'Show Visual Diagram' : 'Show Mermaid Source'}
            >
              {showRaw ? <Eye className="w-3.5 h-3.5" /> : <FileCode className="w-3.5 h-3.5" />}
            </button>

            {/* Zoom Controls */}
            {!showRaw && !error && svgContent && (
              <>
                <div className="h-3 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
                <button
                  onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.2).toFixed(2))))}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono text-slate-700 dark:text-slate-300 min-w-[42px] text-center font-medium">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  onClick={() => setZoom((z) => Math.min(5.0, Number((z + 0.25).toFixed(2))))}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleResetView}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition"
                  title="Reset Zoom & Pan"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <div className="h-3 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

            {/* Copy Source */}
            <button
              onClick={handleCopyCode}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition"
              title="Copy Mermaid Code"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            {/* Download SVG */}
            {!showRaw && !error && svgContent && (
              <button
                onClick={handleDownloadSVG}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition"
                title="Download SVG"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Fullscreen Toggle */}
            <button
              onClick={() => setIsFullscreen(true)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition"
              title="Fullscreen Mode"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Optional Compact Legend Strip */}
        {showLegend && renderCompactLegendStrip()}

        {/* Content Area */}
        {renderContent(false)}
      </div>

      {/* Fullscreen Modal View */}
      {isFullscreen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex flex-col p-6 animate-in fade-in duration-150">
          <div className="bg-[#0b0e16] rounded-3xl border border-[#222c42] shadow-2xl flex-1 flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#1b2336] flex items-center justify-between font-mono">
              <div className="flex items-center space-x-3">
                <span className="font-bold text-white text-base">
                  {title || 'Architecture Diagram'}
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                  Fullscreen HUD
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setIsFullscreen(false)}
                  className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-[#141b28] transition"
                  title="Close Fullscreen"
                >
                  <Minimize2 className="w-5 h-5" />
                </button>
              </div>
            </div>
            {renderContent(true)}
          </div>
        </div>
      )}
    </>
  );
};

export default MermaidViewer;
