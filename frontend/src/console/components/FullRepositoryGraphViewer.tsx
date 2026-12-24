import { useWorkspaceTheme } from '../useWorkspaceTheme';
import { ViewportDialog } from './ViewportDialog';
import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  Share2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Search,
  Maximize2,
  Minimize2,
  FolderTree,
  FileCode,
  Database,
  Route,
  CheckCircle2,
  Layers,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  Compass,
  Move,
  Activity,
  Filter,
  Eye,
  Info,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  X
} from 'lucide-react';
import { ArchitectureNode, ArchitectureEdge, ArchitectureStatistics } from '../types';
import { AggregatedEdge, cyclicSubsystems, filterByRelationship, primaryFlows } from './graphPresentation';

export interface FullRepositoryGraphViewerProps {
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
  statistics?: ArchitectureStatistics;
  repositoryName?: string;
  className?: string;
  onOpenFile?: (filePath: string) => void;
}

type EdgeDisplayMode = 'flow' | 'all' | 'focused';
type TierCategory = 'gateway' | 'core' | 'storage' | 'tests';

interface VisualNodeCard {
  id: string;
  name: string;
  category: TierCategory;
  categoryLabel: string;
  label: string;
  fileCount: number;
  files: string[];
  inDegree: number;
  outDegree: number;
  isCyclic?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  color: {
    bg: string;
    border: string;
    text: string;
    glow: string;
    badge: string;
    headerBg: string;
    accent: string;
  };
}

const darkTier = (accent: string) => ({
  bg: 'var(--ui-surface)', border: 'var(--ui-line)', text: 'var(--ui-ink)',
  glow: 'transparent', badge: 'rm-graph-badge', headerBg: 'var(--ui-raised)', accent,
});
const DARK_TIER_COLORS = {
  gateway: darkTier('var(--ui-accent)'), core: darkTier('var(--ui-amber)'),
  storage: darkTier('var(--ui-cream)'), tests: darkTier('var(--ui-secondary)'),
};

const LIGHT_TIER_COLORS: Record<TierCategory, { bg: string; border: string; text: string; glow: string; badge: string; headerBg: string; accent: string }> = {
  gateway: {
    bg: '#fcfbf8',
    border: '#3d6f9e',
    text: '#295782',
    glow: 'rgba(61, 111, 158, 0.25)',
    badge: 'bg-[#e7eef5] text-[#295782] border-[#3d6f9e]/35',
    headerBg: '#f0ece2',
    accent: '#3d6f9e',
  },
  core: {
    bg: '#fcfbf8',
    border: '#5d4f7a',
    text: '#4a3d63',
    glow: 'rgba(93, 79, 122, 0.24)',
    badge: 'bg-[#ede9f3] text-[#4a3d63] border-[#5d4f7a]/35',
    headerBg: '#f0ece2',
    accent: '#5d4f7a',
  },
  storage: {
    bg: '#fcfbf8',
    border: '#2ea37c',
    text: '#1f7a5c',
    glow: 'rgba(46, 163, 124, 0.24)',
    badge: 'bg-[#e4f3ed] text-[#1f7a5c] border-[#2ea37c]/35',
    headerBg: '#f0ece2',
    accent: '#2ea37c',
  },
  tests: {
    bg: '#fcfbf8',
    border: '#c97b2b',
    text: '#9a5412',
    glow: 'rgba(201, 123, 43, 0.24)',
    badge: 'bg-[#f8efe2] text-[#9a5412] border-[#c97b2b]/35',
    headerBg: '#f0ece2',
    accent: '#c97b2b',
  },
};

export const FullRepositoryGraphViewer: React.FC<FullRepositoryGraphViewerProps> = ({
  nodes,
  edges,
  statistics,
  repositoryName = 'Repository',
  className = '',
  onOpenFile,
}) => {
  const [isDarkTheme] = useWorkspaceTheme();
  const tierColors = isDarkTheme ? DARK_TIER_COLORS : LIGHT_TIER_COLORS;
  const palette = isDarkTheme
    ? {
        gateway: 'var(--ui-accent)',
        core: 'var(--ui-amber)',
        storage: 'var(--ui-cream)',
        tests: 'var(--ui-secondary)',
        inboundLabel: 'var(--ui-amber)',
        outboundLabel: 'var(--ui-cream)',
        selected: 'var(--ui-accent)',
        search: 'var(--ui-secondary)',
        grid: 'var(--ui-accent)',
      }
    : {
        gateway: '#3d6f9e',
        core: '#5d4f7a',
        storage: '#2ea37c',
        tests: '#c97b2b',
        inboundLabel: '#295782',
        outboundLabel: '#9a5412',
        selected: '#26201c',
        search: '#c97b2b',
        grid: '#a99f8d',
      };

  const [edgeMode, setEdgeMode] = useState<EdgeDisplayMode>('flow');
  const [relationshipFilter, setRelationshipFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Pan & Zoom
  const [zoom, setZoom] = useState(1.0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });

  // 1. Discover modules and files accurately
  const { moduleNames, filesByModule, sortedModuleNames } = useMemo(() => {
    const fileMap = new Map<string, string[]>();
    const explicitModules = new Set<string>();

    nodes.forEach((n) => {
      if (n.label === 'Module') {
        const name = n.properties?.name || n.id.split(':').pop();
        if (name) explicitModules.add(name);
      }
    });

    nodes.forEach((n) => {
      if (n.label === 'File' || n.label === 'ConfigFile') {
        const rawPath = (n.properties?.path || n.id).replace(/\\/g, '/');
        let matchedMod = 'root';
        const sorted = Array.from(explicitModules).sort((a, b) => b.length - a.length);
        for (const m of sorted) {
          if (rawPath === m || rawPath.startsWith(m + '/')) {
            matchedMod = m;
            break;
          }
        }
        if (matchedMod === 'root') {
          const parts = rawPath.split('/');
          matchedMod = parts.length > 1 ? parts[0] : 'root';
        }

        const list = fileMap.get(matchedMod) || [];
        // Keep repository-relative paths as evidence. Basenames alone are
        // ambiguous in real repositories (for example, many folders contain index.ts).
        if (!list.includes(rawPath)) list.push(rawPath);
        fileMap.set(matchedMod, list);
        explicitModules.add(matchedMod);
      }
    });

    if (explicitModules.size === 0) {
      explicitModules.add('root');
    }

    const sorted = Array.from(explicitModules).sort((a, b) => b.length - a.length);
    return {
      moduleNames: Array.from(explicitModules),
      filesByModule: new Map(Array.from(fileMap, ([name, paths]) => [name, paths.sort((a, b) => a.localeCompare(b))])),
      sortedModuleNames: sorted,
    };
  }, [nodes]);

  // 2. Resolver: Maps ANY graph node ID to a visual subsystem card
  const resolveNodeToCardId = useCallback(
    (nodeId: string): string => {
      if (!nodeId) return 'module:root';

      const parts = nodeId.split(':');
      if (parts.length >= 3 && parts[1] === 'module') {
        return `module:${parts[2]}`;
      }

      if (nodeId.toLowerCase().includes('route:') || nodeId.toLowerCase().includes('endpoint:')) {
        return moduleNames.includes('api') ? 'module:api' : 'module:root';
      }

      const pathCandidate = (parts.length >= 2 ? parts[1] : parts[0]).replace(/\\/g, '/');
      for (const m of sortedModuleNames) {
        if (m !== 'root' && (pathCandidate === m || pathCandidate.startsWith(m + '/'))) {
          return `module:${m}`;
        }
      }

      const firstSeg = pathCandidate.split('/')[0];
      if (pathCandidate.includes('/') && moduleNames.includes(firstSeg)) {
        return `module:${firstSeg}`;
      }

      return 'module:root';
    },
    [moduleNames, sortedModuleNames]
  );

  // 3. Classify modules into 4 architectural tiers
  // Priority: storage checked before core so that db, database, sql modules correctly land in DATA & STORAGE!
  const tierClassification = useMemo(() => {
    const tiers: Record<TierCategory, string[]> = {
      gateway: [],
      core: [],
      storage: [],
      tests: [],
    };

    moduleNames.forEach((mod) => {
      const lower = mod.toLowerCase();
      if (
        lower.includes('test') ||
        lower.includes('spec') ||
        lower.includes('eval') ||
        lower.includes('mock') ||
        lower.includes('benchmark') ||
        lower.includes('verify')
      ) {
        tiers.tests.push(mod);
      } else if (
        lower.includes('db') ||
        lower.includes('data') ||
        lower.includes('model') ||
        lower.includes('schema') ||
        lower.includes('storage') ||
        lower.includes('sql') ||
        lower.includes('store') ||
        lower.includes('entity') ||
        lower.includes('migration') ||
        lower.includes('manifest') ||
        lower.includes('table') ||
        lower.includes('queries')
      ) {
        tiers.storage.push(mod);
      } else if (
        lower.includes('api') ||
        lower.includes('route') ||
        lower.includes('endpoint') ||
        lower.includes('gateway') ||
        lower.includes('server') ||
        lower.includes('controller') ||
        lower.includes('handler') ||
        lower.includes('view') ||
        lower.includes('web') ||
        lower === 'root'
      ) {
        tiers.gateway.push(mod);
      } else {
        tiers.core.push(mod);
      }
    });

    if (tiers.gateway.length === 0) {
      tiers.gateway.push('root');
    }

    return tiers;
  }, [moduleNames]);

  // 4. Aggregate cross-subsystem edges & compute degrees
  const { allAggregatedEdges, cardDegreeMap, callerDependencyMap, cyclicCardIds } = useMemo(() => {
    const edgeMap = new Map<string, { fromId: string; toId: string; count: number; rels: Record<string, number> }>();
    const inDeg: Record<string, number> = {};
    const outDeg: Record<string, number> = {};
    const callers: Record<string, { id: string; count: number; rel: string }[]> = {};
    const dependencies: Record<string, { id: string; count: number; rel: string }[]> = {};

    edges.forEach((e) => {
      const fromCardId = resolveNodeToCardId(e.source_id);
      const toCardId = resolveNodeToCardId(e.target_id);

      if (fromCardId && toCardId && fromCardId !== toCardId) {
        const key = `${fromCardId}->${toCardId}`;
        const existing = edgeMap.get(key) || {
          fromId: fromCardId,
          toId: toCardId,
          count: 0,
          rels: {},
        };

        const rel = e.relationship || (e as any).type || 'CALLS';
        existing.count += 1;
        existing.rels[rel] = (existing.rels[rel] || 0) + 1;
        edgeMap.set(key, existing);

        outDeg[fromCardId] = (outDeg[fromCardId] || 0) + 1;
        inDeg[toCardId] = (inDeg[toCardId] || 0) + 1;
      }
    });

    const allList: AggregatedEdge[] = [];
    edgeMap.forEach((val, key) => {
      let primaryRel = 'CALLS';
      if (val.rels['TESTS']) primaryRel = 'TESTS';
      else if (val.rels['EXPOSES_ROUTE']) primaryRel = 'EXPOSES_ROUTE';
      else if (val.rels['PERSISTS']) primaryRel = 'PERSISTS';
      else if (val.rels['IMPORTS'] && (!val.rels['CALLS'] || val.rels['IMPORTS'] > val.rels['CALLS']))
        primaryRel = 'IMPORTS';
      else if (val.rels['CALLS']) primaryRel = 'CALLS';
      else {
        const top = Object.entries(val.rels).sort((a, b) => b[1] - a[1])[0];
        if (top) primaryRel = top[0];
      }

      const fromMod = val.fromId.replace('module:', '');
      const toMod = val.toId.replace('module:', '');
      const fromCat = Object.keys(tierClassification).find((k) =>
        tierClassification[k as TierCategory].includes(fromMod)
      );
      const toCat = Object.keys(tierClassification).find((k) =>
        tierClassification[k as TierCategory].includes(toMod)
      );
      const isCrossTier = fromCat !== toCat;

      const edgeObj: AggregatedEdge = {
        id: key,
        fromId: val.fromId,
        toId: val.toId,
        count: val.count,
        primaryRel,
        relationships: val.rels,
        label: `${primaryRel.toLowerCase()} (${val.count})`,
        isCrossTier,
      };

      allList.push(edgeObj);

      if (!callers[val.toId]) callers[val.toId] = [];
      callers[val.toId].push({ id: val.fromId, count: val.count, rel: primaryRel });

      if (!dependencies[val.fromId]) dependencies[val.fromId] = [];
      dependencies[val.fromId].push({ id: val.toId, count: val.count, rel: primaryRel });
    });

    allList.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));

    return {
      allAggregatedEdges: allList,
      cardDegreeMap: { inDeg, outDeg },
      callerDependencyMap: { callers, dependencies },
      cyclicCardIds: cyclicSubsystems(allList),
    };
  }, [edges, resolveNodeToCardId, tierClassification]);

  const relationshipTypes = useMemo(() => [...new Set(allAggregatedEdges.flatMap((edge) =>
    Object.keys(edge.relationships)))].sort(), [allAggregatedEdges]);
  const filteredEdges = useMemo(() => filterByRelationship(allAggregatedEdges, relationshipFilter),
    [allAggregatedEdges, relationshipFilter]);
  const flowEdges = useMemo(() => primaryFlows(filteredEdges), [filteredEdges]);

  // 5. Build Ordered Visual Cards with Clean Multi-Column Geometry
  const visualCards = useMemo(() => {
    const cards: VisualNodeCard[] = [];

    const tierOrder: { cat: TierCategory; label: string }[] = [
      { cat: 'gateway', label: '1. API & Gateway' },
      { cat: 'core', label: '2. Core Subsystems' },
      { cat: 'storage', label: '3. Data & Storage' },
      { cat: 'tests', label: '4. Tests & Quality' },
    ];

    const cardWidth = 260;
    const cardHeight = 74;
    const verticalGap = 18;
    const subColGap = 24;
    const tierColumnGap = 130;
    const startY = 80;
    const maxRowsPerSubCol = 5;

    let currentX = 60;

    tierOrder.forEach((t) => {
      const items = tierClassification[t.cat];
      const numSubCols = Math.max(1, Math.ceil(items.length / maxRowsPerSubCol));

      items.forEach((modName, idx) => {
        const subCol = Math.floor(idx / maxRowsPerSubCol);
        const row = idx % maxRowsPerSubCol;
        const posX = currentX + subCol * (cardWidth + subColGap);
        const posY = startY + row * (cardHeight + verticalGap);

        const cardId = `module:${modName}`;
        const files = filesByModule.get(modName) || [];
        const inD = cardDegreeMap.inDeg[cardId] || 0;
        const outD = cardDegreeMap.outDeg[cardId] || 0;
        const isCyclic = cyclicCardIds.has(cardId);

        cards.push({
          id: cardId,
          name: modName === 'root' ? 'root' : modName,
          category: t.cat,
          categoryLabel: t.label,
          label: 'Module',
          fileCount: files.length,
          files,
          inDegree: inD,
          outDegree: outD,
          isCyclic,
          x: posX,
          y: posY,
          width: cardWidth,
          height: cardHeight,
          color: tierColors[t.cat],
        });
      });

      currentX += numSubCols * cardWidth + (numSubCols - 1) * subColGap + tierColumnGap;
    });

    return cards;
  }, [tierClassification, filesByModule, cardDegreeMap, cyclicCardIds, tierColors]);

  const cardMap = useMemo(() => {
    const map = new Map<string, VisualNodeCard>();
    visualCards.forEach((c) => map.set(c.id, c));
    return map;
  }, [visualCards]);

  const activeFocusId = hoveredNodeId || selectedNodeId;
  const selectedCard = selectedNodeId ? cardMap.get(selectedNodeId) : null;

  const searchMatchedIds = useMemo(() => {
    if (!searchQuery.trim()) return new Set<string>();
    const q = searchQuery.toLowerCase().trim();
    const matches = new Set<string>();
    visualCards.forEach((c) => {
      if (c.name.toLowerCase().includes(q) || c.files.some((f) => f.toLowerCase().includes(q))) {
        matches.add(c.id);
      }
    });
    return matches;
  }, [visualCards, searchQuery]);
  const matchedCards = useMemo(() => visualCards
    .filter((card) => searchMatchedIds.has(card.id))
    .sort((left, right) => left.name.localeCompare(right.name)),
  [visualCards, searchMatchedIds]);

  const jumpToCard = (id: string) => {
    const card = cardMap.get(id);
    const container = scrollContainerRef.current;
    if (!card || !container) return;
    setSelectedNodeId(id);
    setEdgeMode('focused');
    container.scrollTo({
      left: Math.max(0, (card.x + card.width / 2) * zoom - container.clientWidth / 2),
      top: Math.max(0, (card.y + card.height / 2) * zoom - container.clientHeight / 2),
      behavior: 'smooth',
    });
  };

  // Edges to display based on active mode
  const activeEdges = useMemo(() => {
    if (edgeMode === 'all') return filteredEdges;
    if (edgeMode === 'focused') {
      if (!activeFocusId) return flowEdges.slice(0, 20);
      return filteredEdges.filter(
        (e) => e.fromId === activeFocusId || e.toId === activeFocusId
      );
    }
    return flowEdges;
  }, [edgeMode, filteredEdges, flowEdges, activeFocusId]);

  // Canvas Dimensions and Headers
  const { totalWidth, totalHeight, tierHeaders } = useMemo(() => {
    let maxX = 1800;
    let maxY = 560;
    visualCards.forEach((c) => {
      if (c.x + c.width > maxX) maxX = c.x + c.width;
      if (c.y + c.height > maxY) maxY = c.y + c.height;
    });

    const headers: { cat: TierCategory; label: string; minX: number; maxX: number; color: string; count: number }[] = [];
    const catMap: Record<TierCategory, { label: string; color: string }> = {
      gateway: { label: 'API & Gateway', color: palette.gateway },
      core: { label: 'Core Subsystems', color: palette.core },
      storage: { label: 'Data & Storage', color: palette.storage },
      tests: { label: 'Tests & Quality', color: palette.tests },
    };

    (['gateway', 'core', 'storage', 'tests'] as TierCategory[]).forEach((cat) => {
      const cardsInTier = visualCards.filter((c) => c.category === cat);
      if (cardsInTier.length > 0) {
        let minX = Infinity;
        let tMaxX = -Infinity;
        cardsInTier.forEach((c) => {
          if (c.x < minX) minX = c.x;
          if (c.x + c.width > tMaxX) tMaxX = c.x + c.width;
        });
        headers.push({
          cat,
          label: catMap[cat].label,
          minX: minX - 12,
          maxX: tMaxX + 12,
          color: catMap[cat].color,
          count: cardsInTier.length,
        });
      }
    });

    return { totalWidth: Math.max(1900, maxX + 90), totalHeight: Math.max(680, maxY + 80), tierHeaders: headers };
  }, [visualCards, palette.gateway, palette.core, palette.storage, palette.tests]);

  // Smooth Scroll Functions ("if issue of space we can use scroll button")
  const scrollToTier = (cat: TierCategory) => {
    const header = tierHeaders.find((h) => h.cat === cat);
    if (header && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ left: Math.max(0, header.minX * zoom - 60), behavior: 'smooth' });
    }
  };

  const scrollLeft = () => {
    scrollContainerRef.current?.scrollBy({ left: -420, behavior: 'smooth' });
  };

  const scrollRight = () => {
    scrollContainerRef.current?.scrollBy({ left: 420, behavior: 'smooth' });
  };

  const scrollToTop = () => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToBottom = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  };

  const centerView = () => {
    if (scrollContainerRef.current) {
      const container = scrollContainerRef.current;
      const targetLeft = Math.max(0, (totalWidth * zoom - container.clientWidth) / 2);
      const targetTop = Math.max(0, (totalHeight * zoom - container.clientHeight) / 2);
      container.scrollTo({ left: targetLeft, top: targetTop, behavior: 'smooth' });
    }
  };

  // Drag-to-pan handlers on scroll container
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input') || target.closest('.interactive-drawer')) return;

    setIsDragging(true);
    if (scrollContainerRef.current) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        scrollLeft: scrollContainerRef.current.scrollLeft,
        scrollTop: scrollContainerRef.current.scrollTop,
      };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !scrollContainerRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    scrollContainerRef.current.scrollLeft = dragStartRef.current.scrollLeft - dx;
    scrollContainerRef.current.scrollTop = dragStartRef.current.scrollTop - dy;
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.15 : 0.15;
      setZoom((z) => Math.max(0.4, Math.min(2.5, Number((z + delta).toFixed(2)))));
    } else {
      // Normal mouse wheel horizontal & vertical scroll
      if (scrollContainerRef.current) {
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          scrollContainerRef.current.scrollLeft += e.deltaX;
        } else {
          // If shift pressed or horizontal intent, scroll horizontally
          if (e.shiftKey) {
            scrollContainerRef.current.scrollLeft += e.deltaY;
          } else {
            scrollContainerRef.current.scrollTop += e.deltaY;
          }
        }
      }
    }
  };

  const handleReset = () => {
    setZoom(1.0);
    setSelectedNodeId(null);
    setHoveredNodeId(null);
    centerView();
  };

  const renderCanvas = () => {
    return (
      <div className="relative w-full overflow-hidden flex flex-col bg-[var(--solid)]">
        {/* Tier Shortcut Bar & Scroll Navigation Toolbar */}
        <div className="p-2.5 px-4 bg-[var(--solid)] border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-3 text-xs font-mono select-none z-20">
          {/* 4 Tier Jump Buttons */}
          <div className="flex items-center space-x-2">
            <span className="text-[10px] uppercase font-bold text-[var(--muted)] mr-1">Jump to Tier:</span>
            <button
              onClick={() => scrollToTier('gateway')}
              className={`px-2.5 py-1 rounded-lg border transition flex items-center space-x-1 ${tierColors.gateway.badge}`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: palette.gateway }} />
              <span>1. API &amp; Gateway</span>
            </button>
            <button
              onClick={() => scrollToTier('core')}
              className={`px-2.5 py-1 rounded-lg border transition flex items-center space-x-1 ${tierColors.core.badge}`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: palette.core }} />
              <span>2. Core Subsystems</span>
            </button>
            <button
              onClick={() => scrollToTier('storage')}
              className={`px-2.5 py-1 rounded-lg border transition flex items-center space-x-1 ${tierColors.storage.badge}`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: palette.storage }} />
              <span>3. Data &amp; Storage</span>
            </button>
            <button
              onClick={() => scrollToTier('tests')}
              className={`px-2.5 py-1 rounded-lg border transition flex items-center space-x-1 ${tierColors.tests.badge}`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: palette.tests }} />
              <span>4. Tests &amp; Quality</span>
            </button>
          </div>

          {/* User-Requested Scroll Navigation Buttons */}
          <div className="flex items-center space-x-1.5 bg-[var(--solid)] p-1 rounded-xl border border-[var(--line)]">
            <span className="text-[10px] text-amber-400 font-bold px-2">Scroll:</span>
            <button
              onClick={scrollLeft}
              className="p-1.5 rounded-lg bg-[var(--solid)] hover:bg-amber-500/20 hover:text-amber-400 text-[var(--ink)] transition flex items-center space-x-1"
              title="Scroll Left"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="text-[10px]">Left</span>
            </button>
            <button
              onClick={scrollRight}
              className="p-1.5 rounded-lg bg-[var(--solid)] hover:bg-amber-500/20 hover:text-amber-400 text-[var(--ink)] transition flex items-center space-x-1"
              title="Scroll Right"
            >
              <span className="text-[10px]">Right</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="h-4 w-px bg-[var(--solid)] mx-1" />
            <button
              onClick={scrollToTop}
              className="p-1.5 rounded-lg bg-[var(--solid)] hover:bg-slate-700 text-[var(--muted)] hover:text-[var(--ink)] transition"
              title="Scroll to Top"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={scrollToBottom}
              className="p-1.5 rounded-lg bg-[var(--solid)] hover:bg-slate-700 text-[var(--muted)] hover:text-[var(--ink)] transition"
              title="Scroll to Bottom"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={centerView}
              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition flex items-center space-x-1 text-[11px]"
              title="Center Diagram View"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Center</span>
            </button>
          </div>
        </div>

        {/* Scrollable Viewport Container */}
        <div
          ref={scrollContainerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
          className={`relative overflow-auto max-h-[720px] min-h-[580px] w-full bg-[var(--solid)] select-none graph-scrollbar border-t border-[var(--line)] ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {/* Dynamic SVG Canvas */}
          <div
            style={{
              width: totalWidth * zoom,
              height: totalHeight * zoom,
              position: 'relative',
              minWidth: '100%',
              minHeight: '580px',
            }}
          >
            {/* Cyber Grid Background */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-20">
              <defs>
                <pattern id="full-cyber-grid" width="36" height="36" patternUnits="userSpaceOnUse">
                  <path d="M 36 0 L 0 0 0 36" fill="none" stroke="var(--line)" strokeWidth="0.8" />
                  <circle cx="0" cy="0" r="1.2" fill={palette.grid} opacity="0.45" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#full-cyber-grid)" />
            </svg>

            {/* SVG Content */}
            <svg
              width={totalWidth * zoom}
              height={totalHeight * zoom}
              viewBox={`0 0 ${totalWidth} ${totalHeight}`}
              className="block"
            >
              <defs>
                {/* Flow Arrow Markers */}
                <marker
                  id="arrow-default"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={palette.gateway} opacity="0.85" />
                </marker>
                <marker
                  id="arrow-inbound"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 9 5 L 0 9 z" fill={palette.gateway} />
                </marker>
                <marker
                  id="arrow-outbound"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 9 5 L 0 9 z" fill={palette.tests} />
                </marker>
                <marker
                  id="arrow-tests"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={palette.storage} opacity="0.85" />
                </marker>
              </defs>

              {/* 1. Tier Column Header Bars (Image 1) */}
              <g className="tier-headers">
                {tierHeaders.map((col) => (
                  <g key={col.cat} transform={`translate(${col.minX}, 24)`}>
                    {/* Header Pill Container */}
                    <rect
                      x="0"
                      y="0"
                      width={col.maxX - col.minX}
                      height="32"
                      rx="8"
                      fill="var(--solid)"
                      stroke="var(--line)"
                      strokeWidth="1.2"
                    />
                    <text
                      x="16"
                      y="21"
                      fill={col.color}
                      fontSize="12"
                      fontFamily="monospace"
                      fontWeight="700"
                      letterSpacing="0.06em"
                    >
                      {col.label.toUpperCase()}
                    </text>
                    <rect
                      x={col.maxX - col.minX - 66}
                      y="7"
                      width="54"
                      height="18"
                      rx="4"
                      fill="var(--solid)"
                    />
                    <text
                      x={col.maxX - col.minX - 39}
                      y="20"
                      fill="var(--muted)"
                      fontSize="10"
                      fontFamily="monospace"
                      textAnchor="middle"
                      fontWeight="600"
                    >
                      {col.count} {col.count === 1 ? 'mod' : 'mods'}
                    </text>
                  </g>
                ))}
              </g>

              {/* 2. Subsystem Interconnection Curves */}
              <g className="edges">
                {activeEdges.map((edge) => {
                  const src = cardMap.get(edge.fromId);
                  const tgt = cardMap.get(edge.toId);
                  if (!src || !tgt) return null;

                  const isInbound = activeFocusId === tgt.id;
                  const isOutbound = activeFocusId === src.id;
                  const isFocused = isInbound || isOutbound;
                  const isDimmed = activeFocusId && !isFocused;

                  let pathD = '';
                  let labelX = 0;
                  let labelY = 0;

                  if (tgt.x > src.x) {
                    const sx = src.x + src.width;
                    const sy = src.y + src.height / 2;
                    const tx = tgt.x;
                    const ty = tgt.y + tgt.height / 2;
                    const dx = Math.max(35, (tx - sx) * 0.5);
                    pathD = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;
                    labelX = (sx + tx) / 2;
                    labelY = (sy + ty) / 2 - 8;
                  } else if (tgt.x < src.x) {
                    const sx = src.x;
                    const sy = src.y + src.height / 2;
                    const tx = tgt.x + tgt.width;
                    const ty = tgt.y + tgt.height / 2;
                    const dx = Math.max(35, (sx - tx) * 0.5);
                    pathD = `M ${sx} ${sy} C ${sx - dx} ${sy}, ${tx + dx} ${ty}, ${tx} ${ty}`;
                    labelX = (sx + tx) / 2;
                    labelY = (sy + ty) / 2 - 8;
                  } else {
                    const sx = src.x + src.width;
                    const sy = src.y + src.height / 2;
                    const tx = tgt.x + tgt.width;
                    const ty = tgt.y + tgt.height / 2;
                    const loopOffset = 40 + Math.min(50, Math.abs(ty - sy) * 0.15);
                    pathD = `M ${sx} ${sy} C ${sx + loopOffset} ${sy}, ${tx + loopOffset} ${ty}, ${tx} ${ty}`;
                    labelX = sx + loopOffset;
                    labelY = (sy + ty) / 2;
                  }

                  let strokeColor = palette.gateway;
                  let markerId = 'url(#arrow-default)';

                  if (isFocused) {
                    if (isInbound) {
                      strokeColor = palette.gateway;
                      markerId = 'url(#arrow-inbound)';
                    } else {
                      strokeColor = palette.tests;
                      markerId = 'url(#arrow-outbound)';
                    }
                  } else {
                    if (edge.primaryRel === 'TESTS') {
                      strokeColor = palette.tests;
                      markerId = 'url(#arrow-tests)';
                    } else if (edge.primaryRel === 'PERSISTS' || tgt.category === 'storage') {
                      strokeColor = palette.storage;
                    } else if (src.category === 'gateway') {
                      strokeColor = palette.gateway;
                    } else {
                      strokeColor = palette.core;
                    }
                  }

                  return (
                    <g key={edge.id} className="transition-opacity duration-150">
                      <path
                        d={pathD}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isFocused ? 2.8 : 1.5}
                        strokeOpacity={isDimmed ? 0.08 : isFocused ? 1.0 : 0.4}
                        strokeDasharray={edge.primaryRel === 'IMPORTS' ? '4 2' : 'none'}
                        markerEnd={markerId}
                        className="transition-all duration-150"
                      />

                      {isFocused && (
                        <g transform={`translate(${labelX}, ${labelY})`}>
                          <rect
                            x="-42"
                            y="-9"
                            width="84"
                            height="18"
                            rx="4"
                            fill="var(--solid)"
                            stroke={strokeColor}
                            strokeWidth="1"
                            filter="drop-shadow(0 2px 4px rgba(0,0,0,0.28))"
                          />
                          <text
                            x="0"
                            y="3"
                            fill={isInbound ? palette.inboundLabel : palette.outboundLabel}
                            fontSize="9.5"
                            fontFamily="monospace"
                            fontWeight="700"
                            textAnchor="middle"
                            className="pointer-events-none select-none"
                          >
                            {isInbound ? `← ${edge.label}` : `${edge.label} →`}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>

              {/* 3. Visual Subsystem Cards (Image 1) */}
              <g className="cards">
                {visualCards.map((card) => {
                  const isSelected = selectedNodeId === card.id;
                  const isHovered = hoveredNodeId === card.id;
                  const isSearchMatch = searchMatchedIds.has(card.id);
                  const isConnectedToFocus =
                    activeFocusId &&
                    (card.id === activeFocusId ||
                      filteredEdges.some(
                        (e) =>
                          (e.fromId === activeFocusId && e.toId === card.id) ||
                          (e.toId === activeFocusId && e.fromId === card.id)
                      ));
                  const isDimmed = activeFocusId && !isConnectedToFocus;

                  return (
                    <g
                      key={card.id}
                      transform={`translate(${card.x}, ${card.y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedNodeId(isSelected ? null : card.id);
                      }}
                      onMouseEnter={() => setHoveredNodeId(card.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      className="cursor-pointer transition-transform duration-100"
                      opacity={isDimmed ? 0.35 : 1}
                    >
                      {/* Cyclic Loop Highlight */}
                      {card.isCyclic && (
                        <ellipse
                          cx={card.width / 2}
                          cy={card.height / 2}
                          rx={card.width / 2 + 14}
                          ry={card.height / 2 + 10}
                          fill="none"
                          stroke={palette.tests}
                          strokeWidth="2.2"
                          strokeDasharray="6 3"
                          className="animate-pulse"
                          filter={isDarkTheme ? undefined : `drop-shadow(0 0 8px ${palette.tests}66)`}
                        />
                      )}

                      {/* Glowing Selection Ring */}
                      {(isSelected || isSearchMatch || isHovered) && (
                        <rect
                          x="-4"
                          y="-4"
                          width={card.width + 8}
                          height={card.height + 8}
                          rx="14"
                          fill="none"
                          stroke={isSelected ? palette.selected : isSearchMatch ? palette.search : card.color.border}
                          strokeWidth="2"
                          className="animate-pulse"
                          filter={`drop-shadow(0 0 10px ${card.color.glow})`}
                        />
                      )}

                      {/* Card Surface */}
                      <rect
                        x="0"
                        y="0"
                        width={card.width}
                        height={card.height}
                        rx="10"
                        fill="var(--solid)"
                        stroke={isSelected ? palette.selected : card.color.border}
                        strokeWidth={isSelected ? '2' : '1.2'}
                        filter={
                          isDarkTheme
                            ? 'drop-shadow(0 6px 14px rgba(2, 16, 22, 0.55))'
                            : 'drop-shadow(0 4px 10px rgba(42, 34, 24, 0.12))'
                        }
                      />

                      {/* Icon Badge Box */}
                      <rect x="10" y="16" width="42" height="42" rx="8" fill="var(--wash)" />
                      <g transform="translate(20, 26)">
                        {card.category === 'gateway' && <Route className="w-5 h-5" style={{ color: palette.gateway }} />}
                        {card.category === 'core' && <FolderTree className="w-5 h-5" style={{ color: palette.core }} />}
                        {card.category === 'storage' && <Database className="w-5 h-5" style={{ color: palette.storage }} />}
                        {card.category === 'tests' && <CheckCircle2 className="w-5 h-5" style={{ color: palette.tests }} />}
                      </g>

                      {/* Card Subsystem Name */}
                      <text
                        x="62"
                        y="35"
                        fill="var(--ink)"
                        fontSize="13"
                        fontFamily="monospace"
                        fontWeight="700"
                        className="select-none pointer-events-none"
                      >
                        {card.name.length > 20 ? card.name.slice(0, 18) + '…' : card.name}
                      </text>

                      {/* Real Connection & File Statistics */}
                      <text
                        x="62"
                        y="53"
                        fill="var(--muted)"
                        fontSize="10"
                        fontFamily="monospace"
                        className="select-none pointer-events-none"
                      >
                        {card.fileCount > 0 ? `${card.fileCount} files • ` : ''}
                        <tspan fill={palette.gateway}>{card.inDegree} in</tspan> /{' '}
                        <tspan fill={palette.tests}>{card.outDegree} out</tspan>
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Quick Architectural Flow Legend at Bottom-Left */}
          <div className="absolute bottom-4 left-4 p-3 bg-[var(--solid)]/95 backdrop-blur border border-[var(--line)] rounded-xl text-xs space-y-1.5 shadow-2xl max-w-xs pointer-events-none z-20">
            <div className="flex items-center space-x-1.5 font-semibold text-[var(--ink)] text-[11px] mb-1 font-mono">
              <Layers className="w-3.5 h-3.5" style={{ color: palette.gateway }} />
              <span>Architecture Flow Legend</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-mono">
              <span className="flex items-center space-x-1.5 text-[var(--ink)]">
                <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: palette.gateway }} />
                <span>Gateway &amp; API</span>
              </span>
              <span className="flex items-center space-x-1.5 text-[var(--ink)]">
                <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: palette.core }} />
                <span>Core Subsystems</span>
              </span>
              <span className="flex items-center space-x-1.5 text-[var(--ink)]">
                <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: palette.storage }} />
                <span>Data &amp; Storage</span>
              </span>
              <span className="flex items-center space-x-1.5 text-[var(--ink)]">
                <span className="w-2.5 h-2.5 rounded" style={{ backgroundColor: palette.tests }} />
                <span>Tests &amp; Quality</span>
              </span>
            </div>
          </div>

          {/* Selected Card Deep Dependency Drawer */}
          {selectedCard && (
            <div className="interactive-drawer absolute top-4 right-4 w-84 max-h-[88%] overflow-y-auto bg-[var(--solid)] backdrop-blur-md border border-[var(--line)] rounded-2xl p-4 shadow-2xl text-xs space-y-3 animate-in fade-in slide-in-from-right duration-200 z-30">
              <div className="flex items-start justify-between pb-2 border-b border-[var(--line)]">
                <div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold border ${selectedCard.color.badge}`}
                  >
                    {selectedCard.categoryLabel}
                  </span>
                  <h3 className="text-sm font-bold text-[var(--ink)] font-mono mt-1 break-all">
                    {selectedCard.name} Subsystem
                  </h3>
                </div>
                <button
                  onClick={() => setSelectedNodeId(null)}
                  className="text-[var(--muted)] hover:text-[var(--ink)] p-1 rounded hover:bg-[var(--wash)] text-base"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* In-Degree / Out-Degree Summary */}
              <div className="grid grid-cols-2 gap-2 text-center font-mono">
                <div className="p-2 rounded bg-[var(--wash)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] uppercase block">Inbound Callers</span>
                  <span className="text-sm font-bold" style={{ color: palette.gateway }}>{selectedCard.inDegree}</span>
                  <span className="text-[9px] text-[var(--muted)] block">in-calls</span>
                </div>
                <div className="p-2 rounded bg-[var(--wash)] border border-[var(--line)]">
                  <span className="text-[10px] text-[var(--muted)] uppercase block">Outbound Calls</span>
                  <span className="text-sm font-bold" style={{ color: palette.tests }}>{selectedCard.outDegree}</span>
                  <span className="text-[9px] text-[var(--muted)] block">dependencies</span>
                </div>
              </div>

              {/* Incoming Callers List */}
              {callerDependencyMap.callers[selectedCard.id]?.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider flex items-center space-x-1 font-mono" style={{ color: palette.gateway }}>
                    <span>← Called By Subsystems ({callerDependencyMap.callers[selectedCard.id].length})</span>
                  </span>
                  <div className="max-h-28 overflow-y-auto space-y-1 font-mono">
                    {callerDependencyMap.callers[selectedCard.id].map((caller, idx) => (
                      <div
                        key={idx}
                        onClick={() => setSelectedNodeId(caller.id)}
                        className="p-1.5 rounded bg-[var(--wash)] hover:bg-[var(--solid)] border border-[var(--line)] text-[11px] text-[var(--ink)] flex items-center justify-between cursor-pointer transition"
                      >
                        <span className="truncate font-semibold" style={{ color: palette.gateway }}>{caller.id.replace('module:', '')}</span>
                        <span className="text-[9.5px] text-[var(--muted)] bg-[var(--solid)] border border-[var(--line)] px-1.5 py-0.5 rounded">
                          {caller.rel.toLowerCase()} ({caller.count})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Outgoing Dependencies List */}
              {callerDependencyMap.dependencies[selectedCard.id]?.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider flex items-center space-x-1 font-mono" style={{ color: palette.tests }}>
                    <span>→ Calls / Depends On ({callerDependencyMap.dependencies[selectedCard.id].length})</span>
                  </span>
                  <div className="max-h-28 overflow-y-auto space-y-1 font-mono">
                    {callerDependencyMap.dependencies[selectedCard.id].map((dep, idx) => (
                      <div
                        key={idx}
                        onClick={() => setSelectedNodeId(dep.id)}
                        className="p-1.5 rounded bg-[var(--wash)] hover:bg-[var(--solid)] border border-[var(--line)] text-[11px] text-[var(--ink)] flex items-center justify-between cursor-pointer transition"
                      >
                        <span className="truncate font-semibold" style={{ color: palette.tests }}>{dep.id.replace('module:', '')}</span>
                        <span className="text-[9.5px] text-[var(--muted)] bg-[var(--solid)] border border-[var(--line)] px-1.5 py-0.5 rounded">
                          {dep.rel.toLowerCase()} ({dep.count})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Contained Files */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold uppercase text-[var(--muted)] tracking-wider font-mono">
                  Files in Subsystem ({selectedCard.files.length})
                </span>
                <div className="max-h-32 overflow-y-auto space-y-1 font-mono">
                  {selectedCard.files.map((f, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => onOpenFile?.(f)}
                      title={f}
                      aria-label={`Repository file: ${f}`}
                      className="w-full text-left p-1.5 rounded bg-[var(--wash)] hover:bg-[var(--solid)] border border-[var(--line)] text-[11px] text-[var(--ink)] flex items-center space-x-1.5"
                    >
                      <FileCode className="w-3.5 h-3.5 shrink-0" style={{ color: palette.gateway }} />
                      <span className="truncate">{f}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={`rounded-2xl border border-[var(--line)] bg-[var(--solid)] overflow-hidden flex flex-col ${className}`}>
      {/* Top Toolbar */}
      <div className="p-4 border-b border-[var(--line)] bg-[var(--solid)] flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Title and Real Stats */}
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2">
            <Share2 className="w-4 h-4" style={{ color: palette.tests }} />
            <h2 className="font-bold text-[var(--ink)] font-mono">Full Repository Topology Graph</h2>
          </div>
          <div className="flex items-center space-x-2 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded bg-[var(--wash)] border border-[var(--line)] font-semibold" style={{ color: palette.gateway }}>
              {visualCards.length} subsystems
            </span>
            <span className="px-2 py-0.5 rounded bg-[var(--wash)] border border-[var(--line)] font-bold" style={{ color: palette.tests }}>
              {allAggregatedEdges.length} connections
            </span>
            <span className="px-2 py-0.5 rounded bg-[var(--wash)] border border-[var(--line)] font-semibold" style={{ color: palette.storage }}>
              {nodes.length} components
            </span>
          </div>
        </div>

        {/* View Mode, Search & Action Controls */}
        <div className="flex items-center space-x-2">
          {/* Edge Filter Toggle */}
          <div className="flex items-center bg-[var(--wash)] border border-[var(--line)] rounded-lg p-0.5 font-mono text-[11px]">
            <button
              onClick={() => setEdgeMode('flow')}
              className={`px-2.5 py-1 rounded transition ${
                edgeMode === 'flow'
                  ? (isDarkTheme ? 'rm-graph-selected border font-bold shadow-sm' : 'bg-[#26201c] text-[#faf8f4] border border-[#26201c] font-bold shadow-sm')
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
              title="Keep the strongest incoming and outgoing links so each connected subsystem remains visible"
            >
              Primary Flows ({flowEdges.length})
            </button>
            <button
              onClick={() => setEdgeMode('all')}
              className={`px-2.5 py-1 rounded transition ${
                edgeMode === 'all'
                  ? (isDarkTheme ? 'rm-graph-selected border font-bold shadow-sm' : 'bg-[#26201c] text-[#faf8f4] border border-[#26201c] font-bold shadow-sm')
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
              title="Show All Cross-Subsystem Connections"
            >
              All Connections ({filteredEdges.length})
            </button>
            <button
              onClick={() => setEdgeMode('focused')}
              className={`px-2.5 py-1 rounded transition ${
                edgeMode === 'focused'
                  ? (isDarkTheme ? 'rm-graph-selected border font-bold shadow-sm' : 'bg-[#26201c] text-[#faf8f4] border border-[#26201c] font-bold shadow-sm')
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
              title="Show Only Connections For Selected Subsystem"
            >
              Focused
            </button>
          </div>

          <select
            aria-label="Filter graph by relationship"
            value={relationshipFilter}
            onChange={(event) => setRelationshipFilter(event.target.value)}
            className="max-w-44 bg-[var(--solid)] border border-[var(--line)] rounded-lg px-2.5 py-1 text-xs text-[var(--ink)] font-mono"
          >
            <option value="all">All relationships</option>
            {relationshipTypes.map((relationship) => <option key={relationship} value={relationship}>{relationship.replace(/_/g, ' ').toLowerCase()}</option>)}
          </select>

          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Search subsystems..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-36 bg-[var(--solid)] border border-[var(--line)] rounded-lg pl-8 pr-2.5 py-1 text-xs text-[var(--ink)] focus:outline-none focus:border-amber-500 font-mono"
            />
          </div>
          {searchQuery.trim() && <select
            aria-label="Jump to matching subsystem"
            value=""
            onChange={(event) => jumpToCard(event.target.value)}
            className="max-w-48 bg-[var(--solid)] border border-[var(--line)] rounded-lg px-2.5 py-1 text-xs text-[var(--ink)] font-mono"
          >
            <option value="">{matchedCards.length} matches · jump to…</option>
            {matchedCards.map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}
          </select>}

          <div className="h-4 w-px bg-[var(--solid)]" />

          {/* Zoom controls */}
          <button
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.2).toFixed(2))))}
            className="p-1.5 rounded hover:bg-[var(--solid)] text-[var(--muted)] hover:text-[var(--ink)] transition"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono text-[var(--muted)] min-w-[36px] text-center font-medium">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(3.0, Number((z + 0.25).toFixed(2))))}
            className="p-1.5 rounded hover:bg-[var(--solid)] text-[var(--muted)] hover:text-[var(--ink)] transition"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleReset}
            className="p-1.5 rounded hover:bg-[var(--solid)] text-[var(--muted)] hover:text-[var(--ink)] transition"
            title="Reset Diagram Position"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1.5 rounded hover:bg-[var(--solid)] text-[var(--muted)] hover:text-[var(--ink)] transition"
            title={isFullscreen ? 'Exit Fullscreen' : 'Expand to Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Graph Canvas */}
      {!isFullscreen && renderCanvas()}

      {/* Fullscreen Overlay */}
      {isFullscreen && (
        <ViewportDialog title="Fullscreen architecture graph" fullscreen onDismiss={() => setIsFullscreen(false)}>
          <div className="h-full flex flex-col bg-[var(--solid)]">
          <div className="p-4 border-b border-[var(--line)] bg-[var(--solid)] flex items-center justify-between text-xs font-mono">
            <div className="flex items-center space-x-3">
              <Share2 className="w-4 h-4 text-amber-400" />
              <span className="font-bold text-[var(--ink)] text-sm">
                Full Repository Topology Graph ({repositoryName})
              </span>
              <span className="text-[var(--muted)]">
                {visualCards.length} subsystems &bull; {allAggregatedEdges.length} connections &bull;{' '}
                {nodes.length} components
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={handleReset}
                className="px-2.5 py-1 rounded bg-[var(--solid)] hover:bg-[var(--solid)] text-[var(--ink)] text-xs font-mono"
              >
                Reset View
              </button>
              <button
                onClick={() => setIsFullscreen(false)}
                className="p-1.5 rounded bg-[var(--solid)] hover:bg-[var(--solid)] text-[var(--ink)]"
                title="Close Fullscreen"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
          {renderCanvas()}
        </div>
        </ViewportDialog>
      )}
    </div>
  );
};

export default FullRepositoryGraphViewer;
