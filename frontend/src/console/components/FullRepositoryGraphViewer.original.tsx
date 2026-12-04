import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Share2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Search,
  Maximize2,
  Minimize2,
  Filter,
  FolderTree,
  FileCode,
  Code2,
  Database,
  Route,
  Activity,
  Layers,
  Sparkles,
  Info,
  ChevronRight,
  Download,
  Copy,
  Check,
  Eye
} from 'lucide-react';
import { ArchitectureNode, ArchitectureEdge, ArchitectureStatistics } from '../types';

export interface FullRepositoryGraphViewerProps {
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
  statistics?: ArchitectureStatistics;
  repositoryName?: string;
  className?: string;
}

type ScopeFilter = 'MODULES' | 'FILES' | 'CLASSES' | 'FULL';

const NODE_COLORS: Record<string, { bg: string; border: string; text: string; glow: string; badge: string }> = {
  Repository: { bg: '#312e81', border: '#818cf8', text: '#e0e7ff', glow: 'rgba(129, 140, 248, 0.4)', badge: 'bg-indigo-600/30 text-indigo-200 border-indigo-500/40' },
  Module: { bg: '#1e1b4b', border: '#a855f7', text: '#f3e8ff', glow: 'rgba(168, 85, 247, 0.4)', badge: 'bg-purple-600/30 text-purple-200 border-purple-500/40' },
  File: { bg: '#082f49', border: '#38bdf8', text: '#e0f2fe', glow: 'rgba(56, 189, 248, 0.3)', badge: 'bg-sky-600/30 text-sky-200 border-sky-500/40' },
  ConfigFile: { bg: '#142738', border: '#0284c7', text: '#bae6fd', glow: 'rgba(2, 132, 199, 0.3)', badge: 'bg-cyan-600/30 text-cyan-200 border-cyan-500/40' },
  Class: { bg: '#451a03', border: '#f59e0b', text: '#fef3c7', glow: 'rgba(245, 158, 11, 0.3)', badge: 'bg-amber-600/30 text-amber-200 border-amber-500/40' },
  Function: { bg: '#064e3b', border: '#10b981', text: '#d1fae5', glow: 'rgba(16, 185, 129, 0.3)', badge: 'bg-emerald-600/30 text-emerald-200 border-emerald-500/40' },
  DatabaseEntity: { bg: '#164e63', border: '#06b6d4', text: '#cffafe', glow: 'rgba(6, 182, 212, 0.3)', badge: 'bg-cyan-600/30 text-cyan-200 border-cyan-500/40' },
  APIRoute: { bg: '#4c0519', border: '#f43f5e', text: '#ffe4e6', glow: 'rgba(244, 63, 94, 0.3)', badge: 'bg-rose-600/30 text-rose-200 border-rose-500/40' },
  Test: { bg: '#365314', border: '#84cc16', text: '#ecfccb', glow: 'rgba(132, 204, 22, 0.3)', badge: 'bg-lime-600/30 text-lime-200 border-lime-500/40' },
};

const DEFAULT_COLOR = {
  bg: '#1e293b',
  border: '#64748b',
  text: '#f1f5f9',
  glow: 'rgba(100, 116, 139, 0.3)',
  badge: 'bg-slate-700/40 text-slate-300 border-slate-600/40',
};

const EDGE_COLORS: Record<string, string> = {
  IMPORTS: '#38bdf8',
  CALLS: '#10b981',
  DEFINES: '#a855f7',
  CONTAINS: '#64748b',
  TESTS: '#84cc16',
  EXPOSES_ROUTE: '#f43f5e',
};

export const FullRepositoryGraphViewer: React.FC<FullRepositoryGraphViewerProps> = ({
  nodes,
  edges,
  statistics,
  repositoryName = 'Repository',
  className = '',
}) => {
  const [scope, setScope] = useState<ScopeFilter>('FILES');
  const [selectedLabel, setSelectedLabel] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedRel, setSelectedRel] = useState<string>('ALL');
  const [selectedNode, setSelectedNode] = useState<ArchitectureNode | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Pan & Zoom
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const svgRef = useRef<SVGSVGElement>(null);

  // Filtered Nodes based on Scope & Label
  const filteredNodes = useMemo(() => {
    let result = nodes;

    if (scope === 'MODULES') {
      result = result.filter((n) => ['Repository', 'Module', 'ConfigFile'].includes(n.label));
    } else if (scope === 'FILES') {
      result = result.filter((n) => ['Repository', 'Module', 'File', 'ConfigFile', 'DatabaseEntity', 'Test'].includes(n.label));
    } else if (scope === 'CLASSES') {
      result = result.filter((n) => ['Repository', 'Module', 'File', 'Class', 'DatabaseEntity'].includes(n.label));
    }

    if (selectedLabel !== 'ALL') {
      result = result.filter((n) => n.label.toUpperCase() === selectedLabel.toUpperCase());
    }

    return result;
  }, [nodes, scope, selectedLabel]);

  const activeNodeIds = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes]);

  // Filtered Edges connecting active nodes
  const filteredEdges = useMemo(() => {
    return edges.filter((e) => {
      if (!activeNodeIds.has(e.source_id) || !activeNodeIds.has(e.target_id)) return false;
      if (selectedRel !== 'ALL' && e.relationship !== selectedRel) return false;
      return true;
    });
  }, [edges, activeNodeIds, selectedRel]);

  // Node Degree Map
  const degreeMap = useMemo(() => {
    const inDeg: Record<string, number> = {};
    const outDeg: Record<string, number> = {};
    filteredEdges.forEach((e) => {
      outDeg[e.source_id] = (outDeg[e.source_id] || 0) + 1;
      inDeg[e.target_id] = (inDeg[e.target_id] || 0) + 1;
    });
    return { inDeg, outDeg };
  }, [filteredEdges]);

  // Layout calculation: Cluster nodes by Module / Package
  const { nodePositions, clusters } = useMemo(() => {
    const pos = new Map<string, { x: number; y: number; r: number }>();
    const clusterMap = new Map<string, { name: string; x: number; y: number; width: number; height: number }>();

    // Group files by module or directory prefix
    const moduleGroups = new Map<string, ArchitectureNode[]>();

    filteredNodes.forEach((n) => {
      let modName = 'core';
      if (n.label === 'Module') {
        modName = n.properties?.name || n.id.split(':').pop() || 'module';
      } else if (n.properties?.path) {
        const parts = n.properties.path.replace(/\\/g, '/').split('/');
        modName = parts.length > 1 ? parts[0] : 'root';
      } else if (n.id.includes(':')) {
        const parts = n.id.split(':');
        modName = parts[1] || 'root';
      }
      const existing = moduleGroups.get(modName) || [];
      existing.push(n);
      moduleGroups.set(modName, existing);
    });

    const groupKeys = Array.from(moduleGroups.keys());
    const cols = Math.max(2, Math.min(4, Math.ceil(Math.sqrt(groupKeys.length))));
    const clusterWidth = 320;
    const clusterHeight = 240;
    const paddingX = 60;
    const paddingY = 60;

    groupKeys.forEach((modName, gIdx) => {
      const col = gIdx % cols;
      const row = Math.floor(gIdx / cols);
      const cX = col * (clusterWidth + paddingX) + 100;
      const cY = row * (clusterHeight + paddingY) + 100;

      clusterMap.set(modName, {
        name: modName,
        x: cX - 20,
        y: cY - 20,
        width: clusterWidth,
        height: clusterHeight,
      });

      const groupNodes = moduleGroups.get(modName) || [];
      const nodeCount = groupNodes.length;

      // Arrange nodes inside cluster circle or grid
      groupNodes.forEach((node, nIdx) => {
        let r = 16;
        if (node.label === 'Repository') r = 26;
        else if (node.label === 'Module') r = 22;
        else if (node.label === 'Class' || node.label === 'DatabaseEntity') r = 18;

        if (nodeCount === 1) {
          pos.set(node.id, { x: cX + clusterWidth / 2, y: cY + clusterHeight / 2, r });
        } else {
          const angle = (2 * Math.PI * nIdx) / nodeCount;
          const radius = Math.min(clusterWidth, clusterHeight) * 0.38;
          const x = cX + clusterWidth / 2 + Math.cos(angle) * radius;
          const y = cY + clusterHeight / 2 + Math.sin(angle) * radius;
          pos.set(node.id, { x, y, r });
        }
      });
    });

    return { nodePositions: pos, clusters: Array.from(clusterMap.values()) };
  }, [filteredNodes]);

  // Search filter matched node IDs
  const searchMatchedIds = useMemo(() => {
    if (!searchQuery.trim()) return new Set<string>();
    const q = searchQuery.toLowerCase().trim();
    const matched = new Set<string>();
    filteredNodes.forEach((n) => {
      const name = (n.properties?.name || n.properties?.path || n.id).toLowerCase();
      if (name.includes(q)) matched.add(n.id);
    });
    return matched;
  }, [filteredNodes, searchQuery]);

  // Selected node incident edges
  const { incidentEdgeSet, neighborNodeSet } = useMemo(() => {
    const edgeSet = new Set<string>();
    const nodeSet = new Set<string>();
    if (!selectedNode) return { incidentEdgeSet: edgeSet, neighborNodeSet: nodeSet };

    filteredEdges.forEach((e) => {
      if (e.source_id === selectedNode.id) {
        edgeSet.add(`${e.source_id}->${e.target_id}`);
        nodeSet.add(e.target_id);
      }
      if (e.target_id === selectedNode.id) {
        edgeSet.add(`${e.source_id}->${e.target_id}`);
        nodeSet.add(e.source_id);
      }
    });

    return { incidentEdgeSet: edgeSet, neighborNodeSet: nodeSet };
  }, [selectedNode, filteredEdges]);

  // Pan & Drag handlers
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

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSelectedNode(null);
  };

  const renderCanvas = () => {
    return (
      <div
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className={`relative overflow-hidden bg-[#070b14] select-none flex-1 min-h-[580px] ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* Background Grid Pattern */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-20">
          <defs>
            <pattern id="full-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1e293b" strokeWidth="0.8" />
              <circle cx="0" cy="0" r="1" fill="#38bdf8" opacity="0.6" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#full-grid)" />
        </svg>

        {/* Main Interactive SVG */}
        <svg
          ref={svgRef}
          className="w-full h-full min-h-[580px]"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 0.12s ease-out',
          }}
        >
          <defs>
            {/* Arrowhead Markers for Edge Types */}
            {Object.entries(EDGE_COLORS).map(([rel, color]) => (
              <marker
                key={rel}
                id={`arrow-${rel}`}
                viewBox="0 0 10 10"
                refX="22"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill={color} opacity="0.85" />
              </marker>
            ))}
            <marker
              id="arrow-default"
              viewBox="0 0 10 10"
              refX="22"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" opacity="0.7" />
            </marker>
          </defs>

          {/* Package / Module Cluster Bounding Boxes */}
          <g className="clusters">
            {clusters.map((c) => (
              <g key={c.name} className="cluster-group">
                <rect
                  x={c.x}
                  y={c.y}
                  width={c.width}
                  height={c.height}
                  rx="14"
                  fill="#0c1322"
                  fillOpacity="0.6"
                  stroke="#1e293b"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <text
                  x={c.x + 14}
                  y={c.y + 20}
                  fill="#94a3b8"
                  fontSize="11"
                  fontFamily="monospace"
                  fontWeight="600"
                  className="select-none uppercase tracking-wider"
                >
                  subsystem: {c.name}
                </text>
              </g>
            ))}
          </g>

          {/* Directed Edges */}
          <g className="edges">
            {filteredEdges.map((e, idx) => {
              const src = nodePositions.get(e.source_id);
              const tgt = nodePositions.get(e.target_id);
              if (!src || !tgt) return null;

              const edgeKey = `${e.source_id}->${e.target_id}`;
              const isHighlighted = incidentEdgeSet.has(edgeKey);
              const isDimmed = selectedNode && !isHighlighted;
              const edgeColor = EDGE_COLORS[e.relationship] || '#64748b';

              // Curved bezier control point
              const dx = tgt.x - src.x;
              const dy = tgt.y - src.y;
              const cx = (src.x + tgt.x) / 2 - dy * 0.15;
              const cy = (src.y + tgt.y) / 2 + dx * 0.15;
              const pathD = `M ${src.x} ${src.y} Q ${cx} ${cy} ${tgt.x} ${tgt.y}`;

              return (
                <path
                  key={idx}
                  d={pathD}
                  fill="none"
                  stroke={isHighlighted ? '#f59e0b' : edgeColor}
                  strokeWidth={isHighlighted ? 2.5 : 1.2}
                  strokeOpacity={isDimmed ? 0.15 : isHighlighted ? 1 : 0.65}
                  markerEnd={`url(#arrow-${e.relationship || 'default'})`}
                  className="transition-all duration-150"
                />
              );
            })}
          </g>

          {/* Interactive Nodes */}
          <g className="nodes">
            {filteredNodes.map((node) => {
              const pos = nodePositions.get(node.id);
              if (!pos) return null;

              const isSelected = selectedNode?.id === node.id;
              const isNeighbor = neighborNodeSet.has(node.id);
              const isSearchMatch = searchMatchedIds.has(node.id);
              const isDimmed = selectedNode && !isSelected && !isNeighbor;
              const colorSpec = NODE_COLORS[node.label] || DEFAULT_COLOR;

              const nodeName = node.properties?.name || node.properties?.path?.split('/')?.pop() || node.id.split(':').pop() || 'node';
              const truncatedName = nodeName.length > 18 ? nodeName.slice(0, 16) + '…' : nodeName;

              return (
                <g
                  key={node.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedNode(node);
                  }}
                  className="cursor-pointer transition-transform duration-100 hover:scale-110"
                  opacity={isDimmed ? 0.25 : 1}
                >
                  {/* Glow circle on select or search match */}
                  {(isSelected || isSearchMatch) && (
                    <circle
                      r={pos.r + 9}
                      fill="none"
                      stroke={isSelected ? '#38bdf8' : '#f59e0b'}
                      strokeWidth="2.5"
                      strokeDasharray={isSearchMatch ? '4 3' : 'none'}
                      className="animate-pulse"
                      opacity="0.9"
                    />
                  )}

                  {/* Main Node Circle */}
                  <circle
                    r={pos.r}
                    fill={colorSpec.bg}
                    stroke={isSelected ? '#ffffff' : colorSpec.border}
                    strokeWidth={isSelected ? 2.5 : 1.6}
                    filter="drop-shadow(0 4px 6px rgba(0, 0, 0, 0.5))"
                  />

                  {/* Node Label Abbreviation */}
                  <text
                    textAnchor="middle"
                    dy="3"
                    fill={colorSpec.text}
                    fontSize={pos.r > 20 ? '10' : '8.5'}
                    fontWeight="700"
                    fontFamily="monospace"
                    className="pointer-events-none select-none uppercase tracking-tighter"
                  >
                    {node.label.slice(0, 3)}
                  </text>

                  {/* Node Text Title below circle */}
                  <text
                    textAnchor="middle"
                    dy={pos.r + 14}
                    fill={isSelected ? '#ffffff' : '#cbd5e1'}
                    fontSize="10"
                    fontFamily="monospace"
                    fontWeight={isSelected ? '700' : '500'}
                    className="pointer-events-none select-none"
                    style={{ textShadow: '0 2px 4px rgba(0,0,0,0.9)' }}
                  >
                    {truncatedName}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Floating Quick Legend in Graph Corner */}
        <div className="absolute bottom-4 left-4 p-3 bg-slate-950/85 backdrop-blur border border-slate-800 rounded-lg text-xs space-y-1.5 shadow-xl max-w-xs pointer-events-none">
          <div className="flex items-center space-x-1.5 font-semibold text-slate-200 text-[11px] mb-1">
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>Codebase Topology Legend</span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-mono">
            <span className="flex items-center space-x-1.5 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500 border border-purple-400" />
              <span>Module / Subsystem</span>
            </span>
            <span className="flex items-center space-x-1.5 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500 border border-sky-400" />
              <span>Source File</span>
            </span>
            <span className="flex items-center space-x-1.5 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 border border-amber-400" />
              <span>Class / Struct</span>
            </span>
            <span className="flex items-center space-x-1.5 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-emerald-400" />
              <span>Function / Handler</span>
            </span>
            <span className="flex items-center space-x-1.5 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 border border-cyan-400" />
              <span>Database Entity</span>
            </span>
            <span className="flex items-center space-x-1.5 text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-rose-400" />
              <span>API Route</span>
            </span>
          </div>
        </div>

        {/* Selected Node Details Drawer */}
        {selectedNode && (
          <div className="absolute top-4 right-4 w-80 max-h-[90%] overflow-y-auto bg-slate-950/95 backdrop-blur-md border border-slate-800 rounded-xl p-4 shadow-2xl text-xs space-y-3 animate-in fade-in slide-in-from-right duration-200">
            <div className="flex items-start justify-between pb-2 border-b border-slate-800">
              <div>
                <span
                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold border ${
                    NODE_COLORS[selectedNode.label]?.badge || DEFAULT_COLOR.badge
                  }`}
                >
                  {selectedNode.label}
                </span>
                <h3 className="text-sm font-bold text-white font-mono mt-1 break-all">
                  {selectedNode.properties?.name || selectedNode.properties?.path?.split('/')?.pop() || selectedNode.id}
                </h3>
              </div>
              <button
                onClick={() => setSelectedNode(null)}
                className="text-slate-500 hover:text-slate-300 p-1 rounded hover:bg-slate-800"
              >
                &times;
              </button>
            </div>

            {/* Centrality Metrics */}
            <div className="grid grid-cols-2 gap-2 text-center font-mono">
              <div className="p-2 rounded bg-slate-900 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase block">In-Degree</span>
                <span className="text-sm font-bold text-sky-400">
                  {degreeMap.inDeg[selectedNode.id] || 0}
                </span>
                <span className="text-[9px] text-slate-500 block">callers / dependants</span>
              </div>
              <div className="p-2 rounded bg-slate-900 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase block">Out-Degree</span>
                <span className="text-sm font-bold text-amber-400">
                  {degreeMap.outDeg[selectedNode.id] || 0}
                </span>
                <span className="text-[9px] text-slate-500 block">callees / imports</span>
              </div>
            </div>

            {/* Properties List */}
            {selectedNode.properties && Object.keys(selectedNode.properties).length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold uppercase text-slate-400 tracking-wider">Properties</span>
                <div className="p-2.5 rounded bg-slate-900 border border-slate-800 space-y-1 font-mono text-[11px]">
                  {Object.entries(selectedNode.properties).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2">
                      <span className="text-slate-500 truncate">{k}:</span>
                      <span className="text-slate-200 truncate font-medium text-right">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Connected Incident Edges */}
            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold uppercase text-slate-400 tracking-wider">
                Direct Dependencies ({incidentEdgeSet.size})
              </span>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {filteredEdges
                  .filter((e) => e.source_id === selectedNode.id || e.target_id === selectedNode.id)
                  .slice(0, 12)
                  .map((e, idx) => {
                    const isOutgoing = e.source_id === selectedNode.id;
                    const neighborId = isOutgoing ? e.target_id : e.source_id;
                    const neighbor = nodes.find((n) => n.id === neighborId);
                    const nName = neighbor?.properties?.name || neighborId.split(':').pop();

                    return (
                      <div
                        key={idx}
                        onClick={() => neighbor && setSelectedNode(neighbor)}
                        className="p-1.5 rounded bg-slate-900/80 hover:bg-slate-800 border border-slate-800/80 flex items-center justify-between cursor-pointer transition text-[11px] font-mono"
                      >
                        <span className="text-slate-400 truncate">
                          {isOutgoing ? '→ calls/imports' : '← invoked by'}
                        </span>
                        <span className="text-slate-200 font-medium truncate ml-2">{nName}</span>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={`rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden flex flex-col ${className}`}>
      {/* Header Toolbar */}
      <div className="p-4 border-b border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Title and Stats */}
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2">
            <Share2 className="w-4 h-4 text-indigo-400" />
            <h2 className="font-semibold text-white">Full Repository Topology Graph</h2>
          </div>
          <div className="flex items-center space-x-2 text-[11px] font-mono text-slate-400">
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-sky-300">
              {filteredNodes.length} nodes
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-emerald-300">
              {filteredEdges.length} connections
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-purple-300">
              {clusters.length} subsystems
            </span>
          </div>
        </div>

        {/* Scope Granularity Switcher */}
        <div className="flex items-center space-x-1 p-0.5 bg-slate-950 rounded-lg border border-slate-800">
          <button
            onClick={() => setScope('MODULES')}
            className={`px-2.5 py-1 rounded text-[11px] font-medium transition ${
              scope === 'MODULES' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Subsystems
          </button>
          <button
            onClick={() => setScope('FILES')}
            className={`px-2.5 py-1 rounded text-[11px] font-medium transition ${
              scope === 'FILES' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Files & Modules
          </button>
          <button
            onClick={() => setScope('CLASSES')}
            className={`px-2.5 py-1 rounded text-[11px] font-medium transition ${
              scope === 'CLASSES' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Classes & Entities
          </button>
          <button
            onClick={() => setScope('FULL')}
            className={`px-2.5 py-1 rounded text-[11px] font-medium transition ${
              scope === 'FULL' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Full Codebase
          </button>
        </div>

        {/* Search & Actions */}
        <div className="flex items-center space-x-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Search graph nodes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-44 bg-slate-950 border border-slate-800 rounded-md pl-8 pr-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 placeholder-slate-600 font-mono"
            />
          </div>

          <div className="h-4 w-px bg-slate-800" />

          {/* Zoom controls */}
          <button
            onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.15).toFixed(2))))}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono text-slate-400 min-w-[32px] text-center font-medium">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.15).toFixed(2))))}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleReset}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
            title="Reset Graph Position"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
            title={isFullscreen ? 'Exit Fullscreen' : 'Expand to Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Filter Chips Bar */}
      <div className="px-4 py-1.5 border-b border-slate-800/70 bg-slate-950/40 flex items-center justify-between text-xs overflow-x-auto whitespace-nowrap gap-2">
        <div className="flex items-center space-x-1.5">
          <span className="text-[10px] uppercase font-semibold text-slate-500 font-mono">Filter Type:</span>
          {['ALL', 'MODULE', 'FILE', 'CLASS', 'FUNCTION', 'DATABASEENTITY'].map((label) => (
            <button
              key={label}
              onClick={() => setSelectedLabel(label)}
              className={`px-2 py-0.5 rounded text-[10px] font-mono transition ${
                selectedLabel === label
                  ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/50 font-medium'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent'
              }`}
            >
              {label === 'DATABASEENTITY' ? 'DATABASE' : label}
            </button>
          ))}
        </div>

        <div className="flex items-center space-x-1.5">
          <span className="text-[10px] uppercase font-semibold text-slate-500 font-mono">Edge Type:</span>
          {['ALL', 'IMPORTS', 'CALLS', 'DEFINES', 'CONTAINS'].map((rel) => (
            <button
              key={rel}
              onClick={() => setSelectedRel(rel)}
              className={`px-2 py-0.5 rounded text-[10px] font-mono transition ${
                selectedRel === rel
                  ? 'bg-sky-600/30 text-sky-300 border border-sky-500/50 font-medium'
                  : 'text-slate-500 hover:bg-slate-800 hover:text-slate-300 border border-transparent'
              }`}
            >
              {rel}
            </button>
          ))}
        </div>
      </div>

      {/* Main Canvas View */}
      {renderCanvas()}

      {/* Fullscreen Overlay */}
      {isFullscreen && (
        <div className="fixed inset-0 z-50 bg-[#070b14] flex flex-col animate-in fade-in duration-150">
          <div className="p-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between text-xs">
            <div className="flex items-center space-x-3">
              <Share2 className="w-4 h-4 text-indigo-400" />
              <span className="font-semibold text-white text-sm">Full Repository Topology Graph ({repositoryName})</span>
              <span className="text-slate-400 font-mono">
                {filteredNodes.length} nodes &bull; {filteredEdges.length} edges
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={handleReset}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-mono"
              >
                Reset View
              </button>
              <button
                onClick={() => setIsFullscreen(false)}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="Close Fullscreen"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
          {renderCanvas()}
        </div>
      )}
    </div>
  );
};

export default FullRepositoryGraphViewer;
