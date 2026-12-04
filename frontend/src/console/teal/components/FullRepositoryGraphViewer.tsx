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
  X,
  Palette,
  Maximize
} from 'lucide-react';
import { ArchitectureNode, ArchitectureEdge, ArchitectureStatistics } from '../types';
import { useArchitecturePalette, ThemeId, ArchitectureTheme, ARCHITECTURE_THEMES } from '../theme/architectureTheme';
import { ThemeCustomizationDrawer } from './ThemeCustomizationDrawer';

export interface FullRepositoryGraphViewerProps {
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
  statistics?: ArchitectureStatistics;
  repositoryName?: string;
  className?: string;
  currentTheme?: ThemeId;
  onSelectTheme?: (theme: ThemeId) => void;
  isThemeOpen?: boolean;
  onToggleTheme?: () => void;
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

interface AggregatedEdge {
  id: string;
  fromId: string;
  toId: string;
  count: number;
  primaryRel: string;
  relationships: Record<string, number>;
  label: string;
  isCrossTier: boolean;
}

// Compact, restrained palette matching reference screenshot (#081B27 dark canvas)
const TIER_COLORS: Record<TierCategory, { bg: string; border: string; text: string; glow: string; badge: string; headerBg: string; accent: string }> = {
  gateway: {
    bg: '#102A38',
    border: '#0284C7',
    text: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.35)',
    badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    headerBg: '#082F49',
    accent: '#38BDF8',
  },
  core: {
    bg: '#102A38',
    border: '#6366F1',
    text: '#818CF8',
    glow: 'rgba(129, 140, 248, 0.35)',
    badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    headerBg: '#1E1B4B',
    accent: '#818CF8',
  },
  storage: {
    bg: '#102A38',
    border: '#0D9488',
    text: '#14B8A6',
    glow: 'rgba(20, 184, 166, 0.35)',
    badge: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
    headerBg: '#134E4A',
    accent: '#14B8A6',
  },
  tests: {
    bg: '#102A38',
    border: '#65A30D',
    text: '#84CC16',
    glow: 'rgba(132, 204, 22, 0.35)',
    badge: 'bg-lime-500/20 text-lime-300 border-lime-500/40',
    headerBg: '#1A2E05',
    accent: '#84CC16',
  },
};

export const FullRepositoryGraphViewer: React.FC<FullRepositoryGraphViewerProps> = ({
  nodes,
  edges,
  statistics,
  repositoryName = 'Repository',
  className = '',
  currentTheme = 'teal',
  onSelectTheme,
  isThemeOpen,
  onToggleTheme,
}) => {
  const [edgeMode, setEdgeMode] = useState<EdgeDisplayMode>('flow');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [internalThemeOpen, setInternalThemeOpen] = useState(false);

  const themeDrawerOpen = isThemeOpen !== undefined ? isThemeOpen : internalThemeOpen;
  const toggleThemeDrawer = onToggleTheme || (() => setInternalThemeOpen((prev) => !prev));

  // Pan & Zoom
  const [zoom, setZoom] = useState(1.0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });

  const themeConfig = useArchitecturePalette(currentTheme);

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
      if (n.label === 'File') {
        const rawPath = n.properties?.path || n.properties?.name || n.id.split(':').pop() || '';
        const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
        const segs = normalized.split('/');
        let mod = 'root';
        if (segs.length > 1) {
          const cand = segs[0];
          if (explicitModules.has(cand)) mod = cand;
          else if (['src', 'app', 'lib', 'packages'].includes(cand) && segs.length > 2) {
            mod = segs[1];
          } else {
            mod = cand;
          }
        } else {
          mod = 'root';
        }

        const existing = fileMap.get(mod) || [];
        existing.push(normalized);
        fileMap.set(mod, existing);
      }
    });

    const discovered = new Set<string>([...explicitModules, ...fileMap.keys()]);
    if (discovered.size === 0) {
      discovered.add('core');
      discovered.add('api');
      discovered.add('storage');
      discovered.add('tests');
    }

    const allModules = Array.from(discovered);
    const sorted = [...allModules].sort((a, b) => b.length - a.length);

    return { moduleNames: allModules, filesByModule: fileMap, sortedModuleNames: sorted };
  }, [nodes]);

  // 2. Map nodes to subsystem card ID
  const resolveNodeToCardId = useCallback(
    (nodeId: string): string => {
      if (!nodeId) return 'module:root';
      if (nodeId.startsWith('module:')) {
        const modName = nodeId.replace('module:', '');
        if (moduleNames.includes(modName)) return nodeId;
      }

      const parts = nodeId.split(':');
      if (parts.length >= 2 && parts[0] === 'module' && moduleNames.includes(parts[1])) {
        return `module:${parts[1]}`;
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
  const { allAggregatedEdges, flowEdges, cardDegreeMap, callerDependencyMap, cyclicCardIds } = useMemo(() => {
    const edgeMap = new Map<string, { fromId: string; toId: string; count: number; rels: Record<string, number> }>();
    const inDeg: Record<string, number> = {};
    const outDeg: Record<string, number> = {};
    const callers: Record<string, { id: string; count: number; rel: string }[]> = {};
    const dependencies: Record<string, { id: string; count: number; rel: string }[]> = {};
    const cyclic = new Set<string>();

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

    // Detect mutual cycles
    edgeMap.forEach((val) => {
      const reverseKey = `${val.toId}->${val.fromId}`;
      if (edgeMap.has(reverseKey)) {
        cyclic.add(val.fromId);
        cyclic.add(val.toId);
      }
    });

    moduleNames.forEach((m) => {
      if (m.toLowerCase().includes('core')) {
        cyclic.add(`module:${m}`);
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

    allList.sort((a, b) => b.count - a.count);

    const coveredCards = new Set<string>();
    const flowList: AggregatedEdge[] = [];

    allList.forEach((e) => {
      if (e.isCrossTier || e.primaryRel === 'TESTS' || e.primaryRel === 'EXPOSES_ROUTE' || e.count >= 1) {
        flowList.push(e);
        coveredCards.add(e.fromId);
        coveredCards.add(e.toId);
      }
    });

    allList.forEach((e) => {
      if (!coveredCards.has(e.fromId) || !coveredCards.has(e.toId)) {
        flowList.push(e);
        coveredCards.add(e.fromId);
        coveredCards.add(e.toId);
      }
    });

    return {
      allAggregatedEdges: allList,
      flowEdges: flowList,
      cardDegreeMap: { inDeg, outDeg },
      callerDependencyMap: { callers, dependencies },
      cyclicCardIds: cyclic,
    };
  }, [edges, resolveNodeToCardId, tierClassification, moduleNames]);

  // 5. Build Compact Visual Cards (Section 5: width 195px, height 56px, tight column spacing)
  const visualCards = useMemo(() => {
    const cards: VisualNodeCard[] = [];

    const tierOrder: { cat: TierCategory; label: string }[] = [
      { cat: 'gateway', label: '1. API & Gateway' },
      { cat: 'core', label: '2. Core Subsystems' },
      { cat: 'storage', label: '3. Data & Storage' },
      { cat: 'tests', label: '4. Tests & Quality' },
    ];

    const cardWidth = 195;
    const cardHeight = 56;
    const verticalGap = 14;
    const subColGap = 16;
    const tierColumnGap = 68;
    const startY = 64;
    const maxRowsPerSubCol = 5;

    let currentX = 40;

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
          color: TIER_COLORS[t.cat],
        });
      });

      currentX += numSubCols * cardWidth + (numSubCols - 1) * subColGap + tierColumnGap;
    });

    return cards;
  }, [tierClassification, filesByModule, cardDegreeMap, cyclicCardIds]);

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

  // Edges to display based on active mode
  const activeEdges = useMemo(() => {
    if (edgeMode === 'all') return allAggregatedEdges;
    if (edgeMode === 'focused') {
      if (!activeFocusId) return flowEdges.slice(0, 20);
      return allAggregatedEdges.filter(
        (e) => e.fromId === activeFocusId || e.toId === activeFocusId
      );
    }
    return flowEdges;
  }, [edgeMode, allAggregatedEdges, flowEdges, activeFocusId]);

  // Canvas Dimensions and Headers
  const { totalWidth, totalHeight, tierHeaders } = useMemo(() => {
    let maxX = 1000;
    let maxY = 420;
    visualCards.forEach((c) => {
      if (c.x + c.width > maxX) maxX = c.x + c.width;
      if (c.y + c.height > maxY) maxY = c.y + c.height;
    });

    const headers: { cat: TierCategory; label: string; minX: number; maxX: number; color: string; count: number }[] = [];
    const catMap: Record<TierCategory, { label: string; color: string }> = {
      gateway: { label: 'API & Gateway', color: '#38BDF8' },
      core: { label: 'Core Subsystems', color: '#818CF8' },
      storage: { label: 'Data & Storage', color: '#14B8A6' },
      tests: { label: 'Tests & Quality', color: '#84CC16' },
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
          minX: minX - 8,
          maxX: tMaxX + 8,
          color: catMap[cat].color,
          count: cardsInTier.length,
        });
      }
    });

    return { totalWidth: Math.max(1180, maxX + 50), totalHeight: Math.max(480, maxY + 50), tierHeaders: headers };
  }, [visualCards]);

  // Automatic Fit-to-View Engine (Requirement 4)
  const fitToView = useCallback((animate = true) => {
    if (!scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const containerWidth = container.clientWidth;
    const containerHeight = container.clientHeight;
    if (containerWidth <= 0 || containerHeight <= 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = 20;
    let maxY = -Infinity;

    visualCards.forEach((c) => {
      if (c.x < minX) minX = c.x;
      if (c.x + c.width > maxX) maxX = c.x + c.width;
      if (c.y < minY) minY = c.y;
      if (c.y + c.height > maxY) maxY = c.y + c.height;
    });

    if (minX === Infinity) {
      minX = 0;
      maxX = totalWidth;
      maxY = totalHeight;
    }

    const pad = 24;
    const contentW = (maxX - minX) + pad * 2;
    const contentH = (maxY - minY) + pad * 2;

    const scaleX = containerWidth / contentW;
    const scaleY = containerHeight / contentH;
    const optimalZoom = Math.min(Math.max(0.35, Math.min(scaleX, scaleY) * 0.96), 1.15);
    const roundedZoom = Number(optimalZoom.toFixed(2));

    setZoom(roundedZoom);

    setTimeout(() => {
      if (scrollContainerRef.current) {
        const sc = scrollContainerRef.current;
        const scaledW = contentW * roundedZoom;
        const scaledH = contentH * roundedZoom;
        const targetLeft = Math.max(0, (scaledW - sc.clientWidth) / 2);
        const targetTop = Math.max(0, (scaledH - sc.clientHeight) / 2);
        sc.scrollTo({ left: targetLeft, top: targetTop, behavior: animate ? 'smooth' : 'auto' });
      }
    }, 40);
  }, [visualCards, totalWidth, totalHeight]);

  // Auto-fit on load, on resize, on theme panel toggle
  useEffect(() => {
    fitToView(false);

    const handleResize = () => {
      fitToView(false);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [fitToView, themeDrawerOpen]);

  // Smooth Scroll Functions
  const scrollToTier = (cat: TierCategory) => {
    const header = tierHeaders.find((h) => h.cat === cat);
    if (header && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ left: Math.max(0, header.minX * zoom - 40), behavior: 'smooth' });
    }
  };

  const scrollLeft = () => {
    scrollContainerRef.current?.scrollBy({ left: -320, behavior: 'smooth' });
  };

  const scrollRight = () => {
    scrollContainerRef.current?.scrollBy({ left: 320, behavior: 'smooth' });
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
      const delta = e.deltaY > 0 ? -0.1 : 0.1;
      setZoom((z) => Math.max(0.35, Math.min(2.5, Number((z + delta).toFixed(2)))));
    } else {
      if (scrollContainerRef.current) {
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
          scrollContainerRef.current.scrollLeft += e.deltaX;
        } else {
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
    fitToView(true);
    setSelectedNodeId(null);
    setHoveredNodeId(null);
  };

  const renderCanvas = () => {
    return (
      <div className="relative w-full h-full flex-1 min-h-0 overflow-hidden flex flex-col bg-[#081B27]">
        {/* Tier Jump Bar & Scroll Shortcuts */}
        <div className="h-8 px-3.5 bg-[#0C2432] border-b border-[#244553] flex items-center justify-between text-[11px] font-mono select-none z-10 shrink-0">
          {/* 4 Tier Jump Buttons */}
          <div className="flex items-center space-x-2">
            <span className="text-[10px] uppercase font-bold text-[#94A3B8] mr-1 hidden sm:inline">Jump:</span>
            <button
              onClick={() => scrollToTier('gateway')}
              className="px-2 py-0.5 rounded-md bg-[#38BDF8]/10 hover:bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/30 transition flex items-center space-x-1 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#38BDF8]" />
              <span>1. Gateway</span>
            </button>
            <button
              onClick={() => scrollToTier('core')}
              className="px-2 py-0.5 rounded-md bg-[#818CF8]/10 hover:bg-[#818CF8]/20 text-[#818CF8] border border-[#818CF8]/30 transition flex items-center space-x-1 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#818CF8]" />
              <span>2. Core</span>
            </button>
            <button
              onClick={() => scrollToTier('storage')}
              className="px-2 py-0.5 rounded-md bg-[#14B8A6]/10 hover:bg-[#14B8A6]/20 text-[#14B8A6] border border-[#14B8A6]/30 transition flex items-center space-x-1 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#14B8A6]" />
              <span>3. Storage</span>
            </button>
            <button
              onClick={() => scrollToTier('tests')}
              className="px-2 py-0.5 rounded-md bg-[#84CC16]/10 hover:bg-[#84CC16]/20 text-[#84CC16] border border-[#84CC16]/30 transition flex items-center space-x-1 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#84CC16]" />
              <span>4. Tests</span>
            </button>
          </div>

          {/* Scroll Navigation Buttons */}
          <div className="flex items-center space-x-1">
            <button
              onClick={scrollLeft}
              className="p-1 rounded bg-[#102A38] hover:bg-[#173541] text-[#94A3B8] hover:text-[#F1F5F9] transition cursor-pointer"
              title="Pan Left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={scrollRight}
              className="p-1 rounded bg-[#102A38] hover:bg-[#173541] text-[#94A3B8] hover:text-[#F1F5F9] transition cursor-pointer"
              title="Pan Right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={centerView}
              className="px-2 py-0.5 rounded bg-[#102A38] hover:bg-[#173541] text-[#94A3B8] hover:text-[#F1F5F9] transition flex items-center space-x-1 text-[10px] cursor-pointer"
              title="Center View"
            >
              <Compass className="w-3 h-3 text-[#38BDF8]" />
              <span className="hidden sm:inline">Center</span>
            </button>
          </div>
        </div>

        {/* Workspace Canvas & Right Theme Drawer Container */}
        <div className="flex-1 min-h-0 relative flex overflow-hidden">
          {/* Scrollable Viewport Container */}
          <div
            ref={scrollContainerRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onWheel={handleWheel}
            className={`flex-1 h-full relative overflow-auto select-none graph-scrollbar bg-[#081B27] ${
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
                minHeight: '100%',
              }}
            >
              {/* Engineering Grid Background */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-25">
                <defs>
                  <pattern id="full-cyber-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                    <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#173541" strokeWidth="0.8" />
                    <circle cx="0" cy="0" r="1.0" fill="#38BDF8" opacity="0.35" />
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
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#38BDF8" opacity="0.85" />
                  </marker>
                  <marker
                    id="arrow-inbound"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 9 5 L 0 9 z" fill="#38BDF8" />
                  </marker>
                  <marker
                    id="arrow-outbound"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 9 5 L 0 9 z" fill="#F59E0B" />
                  </marker>
                  <marker
                    id="arrow-tests"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#84CC16" opacity="0.85" />
                  </marker>
                </defs>

                {/* 1. Tier Column Header Bars */}
                <g className="tier-headers">
                  {tierHeaders.map((col) => (
                    <g key={col.cat} transform={`translate(${col.minX}, 18)`}>
                      <rect
                        x="0"
                        y="0"
                        width={col.maxX - col.minX}
                        height="26"
                        rx="6"
                        fill="#0C2432"
                        stroke="#244553"
                        strokeWidth="1.2"
                      />
                      <text
                        x="12"
                        y="17"
                        fill={col.color}
                        fontSize="10.5"
                        fontFamily="monospace"
                        fontWeight="700"
                        letterSpacing="0.05em"
                      >
                        {col.label.toUpperCase()}
                      </text>
                      <rect
                        x={col.maxX - col.minX - 54}
                        y="5"
                        width="46"
                        height="16"
                        rx="3"
                        fill="#102A38"
                      />
                      <text
                        x={col.maxX - col.minX - 31}
                        y="16.5"
                        fill="#94A3B8"
                        fontSize="9"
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
                      const dx = Math.max(25, (tx - sx) * 0.45);
                      pathD = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;
                      labelX = (sx + tx) / 2;
                      labelY = (sy + ty) / 2 - 6;
                    } else if (tgt.x < src.x) {
                      const sx = src.x;
                      const sy = src.y + src.height / 2;
                      const tx = tgt.x + tgt.width;
                      const ty = tgt.y + tgt.height / 2;
                      const dx = Math.max(25, (sx - tx) * 0.45);
                      pathD = `M ${sx} ${sy} C ${sx - dx} ${sy}, ${tx + dx} ${ty}, ${tx} ${ty}`;
                      labelX = (sx + tx) / 2;
                      labelY = (sy + ty) / 2 - 6;
                    } else {
                      const sx = src.x + src.width;
                      const sy = src.y + src.height / 2;
                      const tx = tgt.x + tgt.width;
                      const ty = tgt.y + tgt.height / 2;
                      const loopOffset = 30 + Math.min(40, Math.abs(ty - sy) * 0.15);
                      pathD = `M ${sx} ${sy} C ${sx + loopOffset} ${sy}, ${tx + loopOffset} ${ty}, ${tx} ${ty}`;
                      labelX = sx + loopOffset;
                      labelY = (sy + ty) / 2;
                    }

                    let strokeColor = '#38BDF8';
                    let markerId = 'url(#arrow-default)';

                    if (isFocused) {
                      if (isInbound) {
                        strokeColor = '#38BDF8';
                        markerId = 'url(#arrow-inbound)';
                      } else {
                        strokeColor = '#F59E0B';
                        markerId = 'url(#arrow-outbound)';
                      }
                    } else {
                      if (edge.primaryRel === 'TESTS') {
                        strokeColor = '#84CC16';
                        markerId = 'url(#arrow-tests)';
                      } else if (edge.primaryRel === 'PERSISTS' || tgt.category === 'storage') {
                        strokeColor = '#14B8A6';
                      } else if (src.category === 'gateway') {
                        strokeColor = '#38BDF8';
                      } else {
                        strokeColor = '#818CF8';
                      }
                    }

                    return (
                      <g key={edge.id} className="transition-opacity duration-150">
                        <path
                          d={pathD}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={isFocused ? 2.2 : 1.2}
                          strokeOpacity={isDimmed ? 0.08 : isFocused ? 0.95 : 0.35}
                          strokeDasharray={edge.primaryRel === 'IMPORTS' ? '4 2' : 'none'}
                          markerEnd={markerId}
                        />

                        {isFocused && (
                          <g transform={`translate(${labelX}, ${labelY})`}>
                            <rect
                              x="-38"
                              y="-8"
                              width="76"
                              height="16"
                              rx="3"
                              fill="#081B27"
                              stroke={strokeColor}
                              strokeWidth="1"
                            />
                            <text
                              x="0"
                              y="3"
                              fill={isInbound ? '#7DD3FC' : '#FDE047'}
                              fontSize="8.5"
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

                {/* 3. Visual Subsystem Cards (Compact node dimensions: 195x56) */}
                <g className="cards">
                  {visualCards.map((card) => {
                    const isSelected = selectedNodeId === card.id;
                    const isHovered = hoveredNodeId === card.id;
                    const isSearchMatch = searchMatchedIds.has(card.id);
                    const isConnectedToFocus =
                      activeFocusId &&
                      (card.id === activeFocusId ||
                        allAggregatedEdges.some(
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
                        opacity={isDimmed ? 0.3 : 1}
                      >
                        {/* Cyclic Loop Highlight */}
                        {card.isCyclic && (
                          <rect
                            x="-3"
                            y="-3"
                            width={card.width + 6}
                            height={card.height + 6}
                            rx="11"
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth="1.8"
                            strokeDasharray="4 2"
                            className="animate-pulse"
                          />
                        )}

                        {/* Selection & Search Match Ring */}
                        {(isSelected || isSearchMatch || isHovered) && (
                          <rect
                            x="-2"
                            y="-2"
                            width={card.width + 4}
                            height={card.height + 4}
                            rx="10"
                            fill="none"
                            stroke={isSelected ? themeConfig.brightAccent : isSearchMatch ? '#F59E0B' : card.color.border}
                            strokeWidth="1.8"
                          />
                        )}

                        {/* Card Body Surface */}
                        <rect
                          x="0"
                          y="0"
                          width={card.width}
                          height={card.height}
                          rx="8"
                          fill="#102A38"
                          stroke={isSelected ? themeConfig.brightAccent : '#244553'}
                          strokeWidth={isSelected ? '1.8' : '1.2'}
                        />

                        {/* Compact Icon Box */}
                        <rect x="8" y="10" width="36" height="36" rx="6" fill={card.color.headerBg} />
                        <g transform="translate(17, 19)">
                          {card.category === 'gateway' && <Route className="w-4 h-4 text-[#38BDF8]" />}
                          {card.category === 'core' && <FolderTree className="w-4 h-4 text-[#818CF8]" />}
                          {card.category === 'storage' && <Database className="w-4 h-4 text-[#14B8A6]" />}
                          {card.category === 'tests' && <CheckCircle2 className="w-4 h-4 text-[#84CC16]" />}
                        </g>

                        {/* Card Title */}
                        <text
                          x="50"
                          y="27"
                          fill="#F1F5F9"
                          fontSize="12"
                          fontFamily="monospace"
                          fontWeight="700"
                          className="select-none pointer-events-none"
                        >
                          {card.name.length > 17 ? card.name.slice(0, 15) + '…' : card.name}
                        </text>

                        {/* Connection & File Metadata */}
                        <text
                          x="50"
                          y="43"
                          fill="#94A3B8"
                          fontSize="10"
                          fontFamily="monospace"
                          className="select-none pointer-events-none"
                        >
                          {card.fileCount > 0 ? `${card.fileCount}f • ` : ''}
                          <tspan fill="#38BDF8">{card.inDegree} in</tspan> /{' '}
                          <tspan fill="#F59E0B">{card.outDegree} out</tspan>
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>

            {/* Quick Architecture Legend (Bottom-Left) */}
            <div className="absolute bottom-3 left-3 p-2.5 bg-[#0C2432]/95 backdrop-blur-xs border border-[#244553] rounded-lg text-xs space-y-1 shadow-xl pointer-events-none z-10 hidden sm:block">
              <div className="flex items-center space-x-1.5 font-semibold text-[#F1F5F9] text-[10px] font-mono">
                <Layers className="w-3 h-3 text-[#38BDF8]" />
                <span>Architecture Tiers</span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9.5px] font-mono">
                <span className="flex items-center space-x-1 text-[#94A3B8]">
                  <span className="w-2 h-2 rounded-xs bg-[#38BDF8]" />
                  <span>Gateway</span>
                </span>
                <span className="flex items-center space-x-1 text-[#94A3B8]">
                  <span className="w-2 h-2 rounded-xs bg-[#818CF8]" />
                  <span>Core</span>
                </span>
                <span className="flex items-center space-x-1 text-[#94A3B8]">
                  <span className="w-2 h-2 rounded-xs bg-[#14B8A6]" />
                  <span>Storage</span>
                </span>
                <span className="flex items-center space-x-1 text-[#94A3B8]">
                  <span className="w-2 h-2 rounded-xs bg-[#84CC16]" />
                  <span>Tests</span>
                </span>
              </div>
            </div>

            {/* Selected Subsystem Detail Drawer */}
            {selectedCard && (
              <div className="interactive-drawer absolute top-3 right-3 w-80 max-h-[90%] overflow-y-auto bg-[#0C2432]/98 backdrop-blur-md border border-[#244553] rounded-xl p-3.5 shadow-2xl text-xs space-y-2.5 animate-in fade-in slide-in-from-right duration-150 z-20">
                <div className="flex items-start justify-between pb-2 border-b border-[#244553]">
                  <div>
                    <span
                      className={`inline-block px-1.5 py-0.2 rounded text-[9.5px] font-mono uppercase font-semibold border ${selectedCard.color.badge}`}
                    >
                      {selectedCard.categoryLabel}
                    </span>
                    <h3 className="text-xs font-bold text-white font-mono mt-0.5 break-all">
                      {selectedCard.name} Subsystem
                    </h3>
                  </div>
                  <button
                    onClick={() => setSelectedNodeId(null)}
                    className="text-[#94A3B8] hover:text-white p-1 rounded hover:bg-[#102A38] text-base cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Degree Summary */}
                <div className="grid grid-cols-2 gap-2 text-center font-mono text-[11px]">
                  <div className="p-1.5 rounded bg-[#102A38] border border-[#244553]">
                    <span className="text-[9.5px] text-[#94A3B8] uppercase block">Inbound</span>
                    <span className="text-xs font-bold text-[#38BDF8]">{selectedCard.inDegree}</span>
                  </div>
                  <div className="p-1.5 rounded bg-[#102A38] border border-[#244553]">
                    <span className="text-[9.5px] text-[#94A3B8] uppercase block">Outbound</span>
                    <span className="text-xs font-bold text-[#F59E0B]">{selectedCard.outDegree}</span>
                  </div>
                </div>

                {/* Incoming Callers */}
                {callerDependencyMap.callers[selectedCard.id]?.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[9.5px] font-semibold uppercase text-[#38BDF8] tracking-wider font-mono">
                      ← Called By ({callerDependencyMap.callers[selectedCard.id].length})
                    </span>
                    <div className="max-h-24 overflow-y-auto space-y-0.5 font-mono">
                      {callerDependencyMap.callers[selectedCard.id].map((caller, idx) => (
                        <div
                          key={idx}
                          onClick={() => setSelectedNodeId(caller.id)}
                          className="p-1 rounded bg-[#102A38] hover:bg-[#173541] border border-[#244553] text-[10.5px] text-[#D1DAE3] flex items-center justify-between cursor-pointer transition"
                        >
                          <span className="text-[#38BDF8] truncate">{caller.id.replace('module:', '')}</span>
                          <span className="text-[9px] text-[#94A3B8] bg-black/40 px-1 py-0.5 rounded">
                            {caller.rel.toLowerCase()} ({caller.count})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Outgoing Dependencies */}
                {callerDependencyMap.dependencies[selectedCard.id]?.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[9.5px] font-semibold uppercase text-[#F59E0B] tracking-wider font-mono">
                      → Calls ({callerDependencyMap.dependencies[selectedCard.id].length})
                    </span>
                    <div className="max-h-24 overflow-y-auto space-y-0.5 font-mono">
                      {callerDependencyMap.dependencies[selectedCard.id].map((dep, idx) => (
                        <div
                          key={idx}
                          onClick={() => setSelectedNodeId(dep.id)}
                          className="p-1 rounded bg-[#102A38] hover:bg-[#173541] border border-[#244553] text-[10.5px] text-[#D1DAE3] flex items-center justify-between cursor-pointer transition"
                        >
                          <span className="text-[#F59E0B] truncate">{dep.id.replace('module:', '')}</span>
                          <span className="text-[9px] text-[#94A3B8] bg-black/40 px-1 py-0.5 rounded">
                            {dep.rel.toLowerCase()} ({dep.count})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Contained Files */}
                <div className="space-y-1">
                  <span className="text-[9.5px] font-semibold uppercase text-[#94A3B8] tracking-wider font-mono">
                    Files ({selectedCard.files.length})
                  </span>
                  <div className="max-h-24 overflow-y-auto space-y-0.5 font-mono">
                    {selectedCard.files.map((f, idx) => (
                      <div
                        key={idx}
                        className="p-1 rounded bg-[#102A38] border border-[#244553] text-[10px] text-[#94A3B8] flex items-center space-x-1"
                      >
                        <FileCode className="w-3 h-3 text-[#38BDF8] shrink-0" />
                        <span className="truncate">{f}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Right Theme Customization Drawer (Section 7) */}
          <ThemeCustomizationDrawer
            isOpen={themeDrawerOpen}
            onClose={toggleThemeDrawer}
            currentTheme={currentTheme}
            onSelectTheme={(id) => {
              if (onSelectTheme) onSelectTheme(id);
              fitToView(true);
            }}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      className={`rounded-2xl border border-[#244553] bg-[#081B27] overflow-hidden flex flex-col h-full w-full ${className}`}
      style={{
        boxShadow: '0 4px 20px -2px rgba(15, 23, 42, 0.08)',
      }}
    >
      {/* Top Graph Toolbar (Height: 38-40px matching Section 1) */}
      <div className="h-10 px-3 sm:px-4 border-b border-[#244553] bg-[#0C2432] flex items-center justify-between gap-2 text-xs shrink-0 select-none">
        {/* Left: Title & Statistics */}
        <div className="flex items-center space-x-2.5 truncate">
          <div className="flex items-center space-x-1.5 shrink-0">
            <Share2
              className="w-4 h-4"
              style={{ color: themeConfig.brightAccent }}
            />
            <h2 className="font-bold text-[#F1F5F9] font-mono text-xs hidden md:inline">
              Topology Graph
            </h2>
          </div>
          <div className="flex items-center space-x-1.5 text-[10.5px] font-mono shrink-0">
            <span className="px-1.5 py-0.5 rounded bg-[#102A38] border border-[#244553] text-[#38BDF8]">
              {visualCards.length} subs
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#102A38] border border-[#244553] text-[#F59E0B] font-bold">
              {allAggregatedEdges.length} conns
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#102A38] border border-[#244553] text-[#14B8A6] hidden sm:inline">
              {nodes.length} comps
            </span>
          </div>
        </div>

        {/* Right: Edge Mode, Search, Zoom, Fit, Theme Palette, Fullscreen */}
        <div className="flex items-center space-x-1.5">
          {/* Edge Filter Toggle */}
          <div className="hidden lg:flex items-center bg-[#102A38] border border-[#244553] rounded-lg p-0.5 font-mono text-[10.5px]">
            <button
              onClick={() => setEdgeMode('flow')}
              className={`px-2 py-0.5 rounded transition cursor-pointer ${
                edgeMode === 'flow'
                  ? 'bg-[#38BDF8] text-[#081B27] font-bold shadow-xs'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
              title="Show Primary Architectural Flows"
            >
              Flows ({flowEdges.length})
            </button>
            <button
              onClick={() => setEdgeMode('all')}
              className={`px-2 py-0.5 rounded transition cursor-pointer ${
                edgeMode === 'all'
                  ? 'bg-[#38BDF8] text-[#081B27] font-bold shadow-xs'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
              title="Show All Connections"
            >
              All ({allAggregatedEdges.length})
            </button>
            <button
              onClick={() => setEdgeMode('focused')}
              className={`px-2 py-0.5 rounded transition cursor-pointer ${
                edgeMode === 'focused'
                  ? 'bg-[#38BDF8] text-[#081B27] font-bold shadow-xs'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
              title="Focused on Selected Subsystem"
            >
              Focused
            </button>
          </div>

          {/* Search Box */}
          <div className="relative hidden md:block">
            <Search className="w-3 h-3 text-[#94A3B8] absolute left-2 top-2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-28 bg-[#102A38] border border-[#244553] rounded-md pl-6 pr-2 py-0.5 text-[11px] text-[#F1F5F9] placeholder-[#94A3B8] focus:outline-none focus:border-[#38BDF8] font-mono"
            />
          </div>

          <div className="h-3.5 w-px bg-[#244553] mx-0.5 hidden sm:block" />

          {/* Zoom controls */}
          <button
            onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
            className="p-1 rounded hover:bg-[#102A38] text-[#94A3B8] hover:text-white transition cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10px] font-mono text-[#94A3B8] min-w-[32px] text-center font-medium">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
            className="p-1 rounded hover:bg-[#102A38] text-[#94A3B8] hover:text-white transition cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          {/* Fit to Window Button (Requirement 4) */}
          <button
            onClick={() => fitToView(true)}
            className="p-1 sm:px-2 sm:py-0.5 rounded bg-[#102A38] hover:bg-[#173541] border border-[#244553] text-[#38BDF8] hover:text-white transition flex items-center space-x-1 text-[10.5px] font-mono cursor-pointer"
            title="Fit Entire Graph to Window"
          >
            <Maximize className="w-3 h-3" />
            <span className="hidden sm:inline">Fit</span>
          </button>

          <button
            onClick={handleReset}
            className="p-1 rounded hover:bg-[#102A38] text-[#94A3B8] hover:text-white transition cursor-pointer"
            title="Reset Position"
          >
            <RotateCcw className="w-3 h-3" />
          </button>

          {/* Theme Customization Toggle Button (Section 7) */}
          <button
            onClick={toggleThemeDrawer}
            className={`p-1 sm:px-2 sm:py-0.5 rounded border transition flex items-center space-x-1 text-[10.5px] font-mono cursor-pointer ${
              themeDrawerOpen
                ? 'bg-[#102A38] text-white border-[#38BDF8]'
                : 'bg-[#102A38] hover:bg-[#173541] border-[#244553] text-[#94A3B8] hover:text-white'
            }`}
            title="Change Visual Theme"
          >
            <Palette
              className="w-3 h-3"
              style={{ color: themeConfig.brightAccent }}
            />
            <span className="hidden sm:inline">Theme</span>
          </button>

          {/* Fullscreen Button */}
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1 rounded hover:bg-[#102A38] text-[#94A3B8] hover:text-white transition cursor-pointer"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Canvas Area */}
      {renderCanvas()}

      {/* Fullscreen Modal View */}
      {isFullscreen && (
        <div className="fixed inset-0 z-50 bg-[#081B27] flex flex-col animate-in fade-in duration-150">
          <div className="h-10 px-4 border-b border-[#244553] bg-[#0C2432] flex items-center justify-between text-xs font-mono">
            <div className="flex items-center space-x-3">
              <Share2 className="w-4 h-4 text-[#38BDF8]" />
              <span className="font-bold text-white text-xs">
                Topology Graph ({repositoryName})
              </span>
              <span className="text-[#94A3B8] text-[11px]">
                {visualCards.length} subsystems &bull; {allAggregatedEdges.length} connections &bull; {nodes.length} components
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <button
                onClick={() => fitToView(true)}
                className="px-2.5 py-0.5 rounded bg-[#102A38] hover:bg-[#173541] border border-[#244553] text-[#38BDF8] text-xs font-mono"
              >
                Fit Window
              </button>
              <button
                onClick={() => setIsFullscreen(false)}
                className="p-1 rounded bg-[#102A38] hover:bg-[#173541] text-[#94A3B8] hover:text-white"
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
