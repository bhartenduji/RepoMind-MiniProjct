import React, { useEffect, useState, useMemo } from 'react';
import {
  GitFork,
  Layers,
  RefreshCw,
  FolderTree,
  Code2,
  Database,
  Route,
  Activity,
  ShieldAlert,
  Search,
  ChevronRight,
  ChevronDown,
  Share2
} from 'lucide-react';
import { api } from '../services/api';
import {
  RepositoryArchitectureResponse,
  ArchitectureAnalysisResponse,
  ArchitectureNode,
  ArchitectureEdge,
  DatabaseSchemaResult,
  ApiRouteCatalog,
} from '../types';
import { MermaidViewer } from '../components/MermaidViewer';
import { FullRepositoryGraphViewer } from '../components/FullRepositoryGraphViewer';
import { useArchitecturePalette, ThemeId, ARCHITECTURE_THEMES, getSavedTheme, saveTheme } from '../theme/architectureTheme';

interface ArchExplorerProps {
  selectedRepoId: string;
}

export const ArchitectureExplorer: React.FC<ArchExplorerProps> = ({ selectedRepoId }) => {
  const [archData, setArchData] = useState<RepositoryArchitectureResponse | null>(null);
  const [intelData, setIntelData] = useState<ArchitectureAnalysisResponse | null>(null);
  const [erData, setErData] = useState<DatabaseSchemaResult | null>(null);
  const [routesData, setRoutesData] = useState<ApiRouteCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Active Architecture Navigation Tab (Defaults to Full Repository Graph)
  const [activeTab, setActiveTab] = useState<
    'full_graph' | 'level_overview' | 'level_modules' | 'level_dependencies' | 'level_symbols' | 'level_er' | 'level_api'
  >('full_graph');

  // Search & Filters for Symbol Tree
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedNode, setSelectedNode] = useState<ArchitectureNode | null>(null);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());

  // Interactive Theme Customization State (Requirement 7 & 8)
  const [currentTheme, setCurrentTheme] = useState<ThemeId>(getSavedTheme);
  const [isThemeOpen, setIsThemeOpen] = useState(false);

  const themeConfig = useArchitecturePalette(currentTheme);

  const handleThemeChange = (newTheme: ThemeId) => {
    setCurrentTheme(newTheme);
    saveTheme(newTheme);
  };

  const loadData = async (repoId: string) => {
    if (!repoId) return;
    setLoading(true);
    setError(null);
    try {
      const [archRes, intelRes, erRes, routesRes] = await Promise.allSettled([
        api.repositories.architecture(repoId),
        api.intelligence.architecture(repoId),
        api.repositories.erDiagram(repoId),
        api.repositories.routes(repoId),
      ]);

      if (archRes.status === 'fulfilled') {
        setArchData(archRes.value);
        if (archRes.value.nodes.length > 0) {
          const rootNode = archRes.value.nodes.find((n) => n.label === 'Repository') || archRes.value.nodes[0];
          setSelectedNode(rootNode);
          setExpandedNodes(new Set([rootNode.id]));
        }
      }
      if (intelRes.status === 'fulfilled') {
        setIntelData(intelRes.value);
      }
      if (erRes.status === 'fulfilled') {
        setErData(erRes.value);
      }
      if (routesRes.status === 'fulfilled') {
        setRoutesData(routesRes.value);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load architecture models');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedRepoId) {
      loadData(selectedRepoId);
    }
  }, [selectedRepoId]);

  const toggleExpand = (nodeId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  };

  const nodeMap = useMemo(() => {
    const map = new Map<string, ArchitectureNode>();
    archData?.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [archData]);

  // Tree child hierarchy mapping
  const { rootNodes, childrenMap } = useMemo(() => {
    if (!archData) return { rootNodes: [], childrenMap: new Map<string, ArchitectureNode[]>() };
    const childMap = new Map<string, ArchitectureNode[]>();
    const roots: ArchitectureNode[] = [];
    const hasParent = new Set<string>();

    archData.edges.forEach((edge) => {
      if (edge.relationship === 'CONTAINS' || edge.relationship === 'DEFINES') {
        const target = nodeMap.get(edge.target_id);
        if (target) {
          hasParent.add(edge.target_id);
          const existing = childMap.get(edge.source_id) || [];
          if (!existing.some((n) => n.id === target.id)) {
            childMap.set(edge.source_id, [...existing, target]);
          }
        }
      }
    });

    archData.nodes.forEach((node) => {
      if (node.label === 'Repository' || (!hasParent.has(node.id) && node.label === 'Module')) {
        roots.push(node);
      }
    });

    if (roots.length === 0 && archData.nodes.length > 0) {
      archData.nodes.forEach((n) => {
        if (!hasParent.has(n.id)) roots.push(n);
      });
      if (roots.length === 0) roots.push(archData.nodes[0]);
    }

    return { rootNodes: roots, childrenMap: childMap };
  }, [archData, nodeMap]);

  // Filtered nodes
  const filteredNodes = useMemo(() => {
    if (!archData) return [];
    return archData.nodes.filter((node) => {
      if (typeFilter !== 'ALL' && node.label.toUpperCase() !== typeFilter.toUpperCase()) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const name = (node.properties?.name || node.id).toLowerCase();
        const path = (node.properties?.path || '').toLowerCase();
        return name.includes(q) || path.includes(q);
      }
      return true;
    });
  }, [archData, typeFilter, searchQuery]);

  // Node edges
  const { incomingEdges, outgoingEdges } = useMemo(() => {
    if (!archData || !selectedNode) return { incomingEdges: [], outgoingEdges: [] };
    const inc: { edge: ArchitectureEdge; neighbor?: ArchitectureNode }[] = [];
    const out: { edge: ArchitectureEdge; neighbor?: ArchitectureNode }[] = [];

    archData.edges.forEach((e) => {
      if (e.target_id === selectedNode.id) inc.push({ edge: e, neighbor: nodeMap.get(e.source_id) });
      if (e.source_id === selectedNode.id) out.push({ edge: e, neighbor: nodeMap.get(e.target_id) });
    });

    return { incomingEdges: inc, outgoingEdges: out };
  }, [archData, selectedNode, nodeMap]);

  const levelViews = intelData?.levels || [];
  const l1View = levelViews.find((l) => l.level === 1);
  const l2View = levelViews.find((l) => l.level === 2);

  const renderTreeNode = (node: ArchitectureNode, depth: number = 0): React.ReactNode => {
    const isExpanded = expandedNodes.has(node.id);
    const isSelected = selectedNode?.id === node.id;
    const children = childrenMap.get(node.id) || [];
    const hasChildren = children.length > 0;

    return (
      <div key={node.id} className="select-none">
        <div
          onClick={() => {
            setSelectedNode(node);
            if (hasChildren && !isExpanded) toggleExpand(node.id);
          }}
          style={{ paddingLeft: `${Math.max(8, depth * 16 + 6)}px` }}
          className={`group flex items-center justify-between py-1 px-2 rounded-lg cursor-pointer text-xs transition border ${
            isSelected
              ? 'bg-[#E6F5F3] text-[#008C87] font-semibold border-[#008C87]/30 shadow-xs'
              : 'border-transparent hover:bg-[#F5F7FA] text-[#102033]'
          }`}
        >
          <div className="flex items-center space-x-1.5 truncate">
            {hasChildren ? (
              <button onClick={(e) => toggleExpand(node.id, e)} className="p-0.5 hover:text-[#008C87] text-[#8491A3]">
                {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <span className="w-3.5" />
            )}
            <span className="text-[9.5px] font-mono uppercase text-[#526477] px-1 py-0.2 bg-[#F5F7FA] border border-[#E0E6ED] rounded">
              {node.label.slice(0, 4)}
            </span>
            <span className="truncate">{node.properties?.name || node.properties?.path || node.id.split(':').pop()}</span>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="border-l border-[#E0E6ED] ml-3">
            {children.map((child) => renderTreeNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="h-full flex flex-col p-4 sm:p-5 space-y-3 max-w-[1720px] mx-auto w-full overflow-hidden bg-transparent select-none relative"
      style={{
        '--theme-primary': themeConfig.primaryAccent,
        '--theme-bright': themeConfig.brightAccent,
        '--theme-sidebar': themeConfig.sidebar,
        '--theme-tint': themeConfig.backgroundTint,
        '--theme-border': themeConfig.borderTint,
      } as React.CSSProperties}
    >
      {/* 1. Compact Architecture Header (Section 2) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#E0E6ED] shrink-0">
        <div>
          <div
            className="inline-flex items-center space-x-1.5 text-[10.5px] font-mono font-semibold uppercase tracking-wider mb-0.5"
            style={{ color: themeConfig.primaryAccent }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: themeConfig.primaryAccent }}
            />
            <span>TOPOLOGY &amp; SUBSYSTEMS</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#102033] flex items-center space-x-2">
            <GitFork
              className="w-5 h-5 sm:w-6 sm:h-6"
              style={{ color: themeConfig.primaryAccent }}
            />
            <span>Architecture &amp; Subsystem Explorer</span>
          </h1>
          <p className="text-xs text-[#526477] mt-0.5">
            Hierarchical multi-level model of system architecture, package dependencies, ER schemas, and API routes.
          </p>
        </div>

        <div className="flex items-center space-x-2.5 shrink-0">
          {intelData && (
            <div
              className="flex items-center space-x-1.5 px-3 py-1 rounded-full border text-xs font-mono shadow-xs"
              style={{
                backgroundColor: themeConfig.backgroundTint,
                borderColor: themeConfig.borderTint,
              }}
            >
              <span className="text-[#526477]">Health Index:</span>
              <strong
                className="font-bold"
                style={{ color: themeConfig.primaryAccent }}
              >
                {intelData.overall_health_score == null ? 'Unavailable' : intelData.overall_health_score + '/100'}
              </strong>
            </div>
          )}
          <button
            onClick={() => selectedRepoId && loadData(selectedRepoId)}
            disabled={loading}
            className="btn-secondary !py-1 !px-3 text-xs font-semibold flex items-center space-x-1.5 cursor-pointer shadow-xs"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              style={{ color: themeConfig.primaryAccent }}
            />
            <span>Sync Architecture</span>
          </button>
        </div>
      </div>

      {/* 2. Compact Navigation Tabs (Height: 36px matching Section 3) */}
      <div className="h-9 shrink-0 flex items-center gap-1.5 border-b border-[#E0E6ED] pb-2 text-xs overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('full_graph')}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === 'full_graph'
              ? 'text-white shadow-xs'
              : 'text-[#526477] hover:text-[#102033] hover:bg-white bg-transparent border border-transparent'
          }`}
          style={{
            backgroundColor: activeTab === 'full_graph' ? `var(--arch-tab-fill, ${themeConfig.primaryAccent})` : undefined,
          }}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Full Repository Graph</span>
          {archData && archData.nodes.length > 0 && (
            <span
              className={`text-[9.5px] px-1.5 py-0.2 rounded-full font-bold ${
                activeTab === 'full_graph' ? 'bg-white/20 text-white' : 'text-[#102033]'
              }`}
              style={{
                backgroundColor: activeTab === 'full_graph' ? undefined : themeConfig.backgroundTint,
                color: activeTab === 'full_graph' ? undefined : themeConfig.primaryAccent,
              }}
            >
              {archData.nodes.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('level_overview')}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === 'level_overview'
              ? 'text-white shadow-xs'
              : 'text-[#526477] hover:text-[#102033] hover:bg-white bg-transparent border border-transparent'
          }`}
          style={{
            backgroundColor: activeTab === 'level_overview' ? `var(--arch-tab-fill, ${themeConfig.primaryAccent})` : undefined,
          }}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Level 1: System Overview</span>
        </button>

        <button
          onClick={() => setActiveTab('level_modules')}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === 'level_modules'
              ? 'text-white shadow-xs'
              : 'text-[#526477] hover:text-[#102033] hover:bg-white bg-transparent border border-transparent'
          }`}
          style={{
            backgroundColor: activeTab === 'level_modules' ? `var(--arch-tab-fill, ${themeConfig.primaryAccent})` : undefined,
          }}
        >
          <FolderTree className="w-3.5 h-3.5" />
          <span>Level 2: Packages &amp; Modules</span>
        </button>

        <button
          onClick={() => setActiveTab('level_dependencies')}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === 'level_dependencies'
              ? 'text-white shadow-xs'
              : 'text-[#526477] hover:text-[#102033] hover:bg-white bg-transparent border border-transparent'
          }`}
          style={{
            backgroundColor: activeTab === 'level_dependencies' ? `var(--arch-tab-fill, ${themeConfig.primaryAccent})` : undefined,
          }}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Level 3: Quality &amp; Cycles</span>
          {intelData && intelData.circular_dependencies?.length > 0 && (
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
          )}
        </button>

        <button
          onClick={() => setActiveTab('level_symbols')}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === 'level_symbols'
              ? 'text-white shadow-xs'
              : 'text-[#526477] hover:text-[#102033] hover:bg-white bg-transparent border border-transparent'
          }`}
          style={{
            backgroundColor: activeTab === 'level_symbols' ? `var(--arch-tab-fill, ${themeConfig.primaryAccent})` : undefined,
          }}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>Level 4: Symbol Hierarchy</span>
        </button>

        <button
          onClick={() => setActiveTab('level_er')}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === 'level_er'
              ? 'text-white shadow-xs'
              : 'text-[#526477] hover:text-[#102033] hover:bg-white bg-transparent border border-transparent'
          }`}
          style={{
            backgroundColor: activeTab === 'level_er' ? `var(--arch-tab-fill, ${themeConfig.primaryAccent})` : undefined,
          }}
        >
          <Database className="w-3.5 h-3.5" />
          <span>Database &amp; ER</span>
          {erData && erData.tables_count > 0 && (
            <span
              className={`text-[9.5px] px-1.5 py-0.2 rounded-full font-bold ${
                activeTab === 'level_er' ? 'bg-white/20 text-white' : 'text-[#102033]'
              }`}
              style={{
                backgroundColor: activeTab === 'level_er' ? undefined : themeConfig.backgroundTint,
                color: activeTab === 'level_er' ? undefined : themeConfig.primaryAccent,
              }}
            >
              {erData.tables_count}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('level_api')}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
            activeTab === 'level_api'
              ? 'text-white shadow-xs'
              : 'text-[#526477] hover:text-[#102033] hover:bg-white bg-transparent border border-transparent'
          }`}
          style={{
            backgroundColor: activeTab === 'level_api' ? `var(--arch-tab-fill, ${themeConfig.primaryAccent})` : undefined,
          }}
        >
          <Route className="w-3.5 h-3.5" />
          <span>API Routes</span>
          {routesData && routesData.total_endpoints > 0 && (
            <span
              className={`text-[9.5px] px-1.5 py-0.2 rounded-full font-bold ${
                activeTab === 'level_api' ? 'bg-white/20 text-white' : 'text-[#102033]'
              }`}
              style={{
                backgroundColor: activeTab === 'level_api' ? undefined : themeConfig.backgroundTint,
                color: activeTab === 'level_api' ? undefined : themeConfig.primaryAccent,
              }}
            >
              {routesData.total_endpoints}
            </span>
          )}
        </button>
      </div>

      {/* 3. Main Workspace Area: Fits Available Viewport (Section 1) */}
      <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center text-[#526477] text-xs">
            <div
              className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin mb-2"
              style={{ borderColor: `${themeConfig.primaryAccent} transparent ${themeConfig.primaryAccent} ${themeConfig.primaryAccent}` }}
            />
            <span>Constructing multi-tier architecture view...</span>
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        ) : (
          <>
            {/* FULL REPOSITORY GRAPH (Fills entire available height without scrolling page) */}
            {activeTab === 'full_graph' && (
              <div className="flex-1 min-h-0 h-full w-full flex flex-col overflow-hidden">
                <FullRepositoryGraphViewer
                  nodes={archData?.nodes || []}
                  edges={archData?.edges || []}
                  statistics={archData?.statistics}
                  repositoryName={archData?.repository_id}
                  currentTheme={currentTheme}
                  onSelectTheme={handleThemeChange}
                  isThemeOpen={isThemeOpen}
                  onToggleTheme={() => setIsThemeOpen((prev) => !prev)}
                />
              </div>
            )}

            {/* LEVEL 1: SYSTEM OVERVIEW */}
            {activeTab === 'level_overview' && (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                <div className="repomind-card p-5">
                  <h3 className="text-sm font-bold text-[#102033] mb-0.5">Level 1: System Overview</h3>
                  <p className="text-xs text-[#526477] mb-3">
                    Visual representation of decoupled architectural tiers: UI Presentation, API Gateway, Intelligence Core, and Storage.
                  </p>
                  <MermaidViewer chart={l1View?.mermaid_diagram || ''} title="Level 1: System Architecture Overview" defaultShowLegend={false} />
                </div>
              </div>
            )}

            {/* LEVEL 2: PACKAGES & MODULES */}
            {activeTab === 'level_modules' && (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                <div className="repomind-card p-5">
                  <h3 className="text-sm font-bold text-[#102033] mb-0.5">Level 2: Package Boundaries &amp; Subsystem Graph</h3>
                  <p className="text-xs text-[#526477] mb-3">
                    Dependency flow between major Python packages and service modules.
                  </p>
                  <MermaidViewer chart={l2View?.mermaid_diagram || ''} title="Level 2: Package Boundaries & Dependencies" />
                </div>

                {intelData?.modules && (
                  <div className="repomind-card p-5">
                    <h3 className="text-sm font-bold text-[#102033] mb-2.5">Module Centrality &amp; Coupling Metrics</h3>
                    <div className="max-h-64 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#E0E6ED] bg-[#FAFCFE] text-[#526477] font-semibold uppercase tracking-wider text-[10.5px]">
                          <tr>
                            <th className="py-2 px-3">Module / Component</th>
                            <th className="py-2 px-3">In-Degree (Ca)</th>
                            <th className="py-2 px-3">Out-Degree (Ce)</th>
                            <th className="py-2 px-3">Coupling Score</th>
                            <th className="py-2 px-3">Instability (I)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E0E6ED] font-mono text-xs">
                          {intelData.modules.slice(0, 20).map((m: any, idx: number) => (
                            <tr key={idx} className="hover:bg-[#F5F7FA]">
                              <td className="py-1.5 px-3 text-[#102033] font-sans font-medium">{m.name}</td>
                              <td className="py-1.5 px-3 text-[#526477]">{m.in_degree}</td>
                              <td className="py-1.5 px-3 text-[#526477]">{m.out_degree}</td>
                              <td className="py-1.5 px-3">
                                <span className={`px-2 py-0.5 rounded-full text-[9.5px] font-semibold ${
                                  m.coupling_score >= 12 ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-[#E6F5F3] text-[#008C87]'
                                }`}>
                                  {m.coupling_score}
                                </span>
                              </td>
                              <td className="py-1.5 px-3 text-[#526477]">{m.instability ?? 'N/A'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* LEVEL 3: QUALITY & CYCLES */}
            {activeTab === 'level_dependencies' && (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="repomind-card p-4">
                    <span className="text-[11px] text-[#526477] font-semibold uppercase tracking-wider">Circular Cycles</span>
                    <div className="text-xl font-bold text-[#102033] mt-0.5 font-mono">
                      {intelData?.circular_dependencies?.length || 0}
                    </div>
                    <span className="text-[11px] text-[#8491A3]">Mutual import loops</span>
                  </div>

                  <div className="repomind-card p-4">
                    <span className="text-[11px] text-[#526477] font-semibold uppercase tracking-wider">Coupling Hotspots</span>
                    <div className="text-xl font-bold text-[#102033] mt-0.5 font-mono">
                      {intelData?.hotspots?.length || 0}
                    </div>
                    <span className="text-[11px] text-[#8491A3]">Components degree &ge; 12</span>
                  </div>

                  <div className="repomind-card p-4">
                    <span className="text-[11px] text-[#526477] font-semibold uppercase tracking-wider">Layer Violations</span>
                    <div className="text-xl font-bold text-[#102033] mt-0.5 font-mono">
                      {intelData?.layer_violations?.length || 0}
                    </div>
                    <span className="text-[11px] text-[#8491A3]">Forbidden upward imports</span>
                  </div>
                </div>

                {intelData?.recommendations && intelData.recommendations.length > 0 && (
                  <div className="repomind-card p-5">
                    <h3 className="text-sm font-bold text-[#102033] mb-2.5 flex items-center space-x-2">
                      <ShieldAlert className="w-4 h-4 text-[#008C87]" />
                      <span>Evidence-Backed Architectural Recommendations</span>
                    </h3>
                    <div className="space-y-2.5">
                      {intelData.recommendations.map((rec: any) => (
                        <div key={rec.id} className="p-3.5 rounded-xl bg-[#F5F7FA] border border-[#E0E6ED] space-y-1.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-2">
                              <span className="font-semibold text-[#008C87] text-xs font-mono">[{rec.id}]</span>
                              <span className="text-xs font-bold text-[#102033]">{rec.title}</span>
                            </div>
                            <span className={`text-[9.5px] font-mono uppercase px-2 py-0.5 rounded-full font-semibold ${
                              rec.severity === 'high' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}>
                              {rec.severity}
                            </span>
                          </div>
                          <p className="text-xs text-[#526477]">{rec.problem}</p>
                          <div className="p-2.5 rounded-lg bg-white border border-[#E0E6ED] text-xs text-[#102033] font-sans shadow-xs">
                            <strong>Action:</strong> {rec.suggested_action}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* LEVEL 4: SYMBOL HIERARCHY */}
            {activeTab === 'level_symbols' && (
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-4 overflow-hidden">
                {/* Left Column: Tree Browser */}
                <div className="repomind-card p-3 flex flex-col h-full overflow-hidden">
                  <div className="mb-2 space-y-1.5 shrink-0">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#8491A3] absolute left-2.5 top-2" />
                      <input
                        type="text"
                        placeholder="Filter symbols, files, classes..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-lg pl-8 pr-2.5 py-1 text-xs text-[#102033] focus:outline-none focus:border-[#008C87]"
                      />
                    </div>
                    <div className="flex items-center space-x-1 text-xs">
                      {['ALL', 'MODULE', 'FILE', 'CLASS', 'FUNCTION'].map((type) => (
                        <button
                          key={type}
                          onClick={() => setTypeFilter(type)}
                          className={`px-2 py-0.5 rounded-md text-[9.5px] font-semibold transition cursor-pointer ${
                            typeFilter === type ? 'bg-[#008C87] text-white shadow-xs' : 'text-[#526477] hover:bg-[#F5F7FA]'
                          }`}
                        >
                          {type}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-0.5 pr-1 font-mono">
                    {rootNodes.map((root) => renderTreeNode(root))}
                  </div>
                </div>

                {/* Right Column: Node Details & Edges */}
                <div className="lg:col-span-2 repomind-card p-5 h-full overflow-y-auto space-y-4">
                  {selectedNode ? (
                    <>
                      <div className="border-b border-[#E0E6ED] pb-3">
                        <div className="flex items-center space-x-2">
                          <span className="text-[10px] font-mono px-2 py-0.2 rounded-full bg-[#E6F5F3] text-[#008C87] border border-[#008C87]/20 font-semibold">
                            {selectedNode.label}
                          </span>
                          <h2 className="text-sm font-bold text-[#102033] truncate font-mono">
                            {selectedNode.properties?.name || selectedNode.properties?.path || selectedNode.id}
                          </h2>
                        </div>
                        {selectedNode.properties?.qualified_name && (
                          <p className="text-xs text-[#526477] font-mono mt-0.5">
                            {selectedNode.properties.qualified_name}
                          </p>
                        )}
                      </div>

                      {/* Properties */}
                      <div className="space-y-1.5">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#526477]">Node Properties</h4>
                        <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                          {Object.entries(selectedNode.properties || {}).map(([k, v]) => (
                            <div key={k} className="p-2 rounded-lg bg-[#F5F7FA] border border-[#E0E6ED]">
                              <span className="text-[#8491A3] block text-[9.5px] uppercase font-sans font-medium">{k}</span>
                              <span className="text-[#102033] truncate block font-bold text-[11px]">{String(v)}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Incoming / Outgoing Connections */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#526477] mb-1.5">
                            Incoming Dependencies ({incomingEdges.length})
                          </h4>
                          <div className="space-y-1 max-h-40 overflow-y-auto font-mono text-xs">
                            {incomingEdges.map((e, idx) => (
                              <div key={idx} className="p-2 rounded-lg bg-[#F5F7FA] border border-[#E0E6ED]">
                                <span className="text-[#8491A3] text-[9.5px] block">{e.edge.relationship} from</span>
                                <span className="text-[#102033] truncate block font-medium">{e.neighbor?.properties?.name || e.edge.source_id.split(':').pop()}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div>
                          <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#526477] mb-1.5">
                            Outgoing Dependencies ({outgoingEdges.length})
                          </h4>
                          <div className="space-y-1 max-h-40 overflow-y-auto font-mono text-xs">
                            {outgoingEdges.map((e, idx) => (
                              <div key={idx} className="p-2 rounded-lg bg-[#F5F7FA] border border-[#E0E6ED]">
                                <span className="text-[#8491A3] text-[9.5px] block">{e.edge.relationship} to</span>
                                <span className="text-[#102033] truncate block font-medium">{e.neighbor?.properties?.name || e.edge.target_id.split(':').pop()}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="py-24 text-center text-[#8491A3] text-xs font-mono">
                      Select a symbol or component in the tree to inspect its dependencies and properties.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* LEVEL 5: DATABASE & ER DIAGRAMS */}
            {activeTab === 'level_er' && (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                <div className="repomind-card p-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#102033] flex items-center space-x-2">
                        <Database className="w-4 h-4 text-[#008C87]" />
                        <span>Database &amp; Entity-Relationship (ER) Diagram</span>
                      </h3>
                      <p className="text-xs text-[#526477] mt-0.5">
                        Extracted from migrations, SQLAlchemy / ORM models, and foreign key constraints with cardinalities.
                      </p>
                    </div>
                    {erData && (
                      <div className="flex items-center space-x-2">
                        <span className="px-2 py-0.5 rounded text-xs font-mono font-medium bg-[#E6F5F3] text-[#008C87] border border-[#008C87]/20">
                          {erData.tables_count} tables
                        </span>
                        <span className="px-2 py-0.5 rounded text-xs font-mono font-medium bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0]">
                          {erData.relationships_count} relationships
                        </span>
                      </div>
                    )}
                  </div>

                  <MermaidViewer chart={erData?.mermaid_er || ''} title="Database Relational ER Diagram" defaultShowLegend={false} />
                </div>
              </div>
            )}

            {/* LEVEL 6: API ROUTES & WORKFLOWS */}
            {activeTab === 'level_api' && (
              <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                <div className="repomind-card p-5">
                  <h3 className="text-sm font-bold text-[#102033] mb-0.5 flex items-center space-x-2">
                    <Route className="w-4 h-4 text-[#008C87]" />
                    <span>Request Execution Workflow Sequence Diagram</span>
                  </h3>
                  <p className="text-xs text-[#526477] mb-3">
                    Representative trace of client HTTP invocation, router validation, service dispatch, and database reads/writes.
                  </p>
                  <MermaidViewer chart={routesData?.workflow_sequence_diagram || ''} title="API Route Sequence & Service Workflow" defaultShowLegend={false} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ArchitectureExplorer;
