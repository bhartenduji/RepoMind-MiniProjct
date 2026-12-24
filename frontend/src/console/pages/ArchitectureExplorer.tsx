import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  GitFork,
  Layers,
  AlertTriangle,
  RefreshCw,
  Box,
  CheckCircle2,
  Flame,
  ArrowRight,
  Search,
  ChevronRight,
  ChevronDown,
  FolderTree,
  FileCode,
  Code2,
  Database,
  Route,
  Activity,
  ShieldAlert,
  HelpCircle,
  ExternalLink,
  Key,
  Share2,
  Network,
  Download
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
import { SpatialDiagram } from '../components/SpatialDiagram';
import { MermaidViewer } from '../components/MermaidViewer';
import { FullRepositoryGraphViewer } from '../components/FullRepositoryGraphViewer';
import { AnalysisProvenanceCard } from '../components/AnalysisProvenanceCard';

interface ArchExplorerProps {
  selectedRepoId: string;
  onOpenFile?: (filePath: string) => void;
}

type ArchitectureTab = 'full_graph' | 'level_overview' | 'level_modules' | 'level_dependencies' | 'level_symbols' | 'level_er' | 'level_api';

function dataKind(tab: ArchitectureTab): 'graph' | 'analysis' | 'er' | 'routes' {
  if (tab === 'full_graph' || tab === 'level_symbols') return 'graph';
  if (tab === 'level_er') return 'er';
  if (tab === 'level_api') return 'routes';
  return 'analysis';
}

function focusedErDiagram(chart: string, table: string): string {
  if (!table || !chart.trim().startsWith('erDiagram')) return chart;
  const lines = chart.split('\n');
  const links = lines.filter(line => /^\s*\w+\s+\S*--\S*\s+\w+\s*:/.test(line));
  const relevant = links.filter(line => {
    const parts = line.trim().split(/\s+/);
    return parts[0] === table || parts[2] === table;
  });
  const included = new Set([table]);
  for (const line of relevant) {
    const parts = line.trim().split(/\s+/);
    included.add(parts[0]);
    included.add(parts[2]);
  }
  const output = ['erDiagram', ...relevant];
  let collecting = false;
  for (const line of lines.slice(1)) {
    const opening = line.match(/^\s*(\w+)\s*\{$/);
    if (opening) collecting = included.has(opening[1]);
    if (collecting) output.push(line);
    if (/^\s*\}$/.test(line)) collecting = false;
  }
  return output.join('\n');
}

export const ArchitectureExplorer: React.FC<ArchExplorerProps> = ({ selectedRepoId, onOpenFile }) => {
  const [archData, setArchData] = useState<RepositoryArchitectureResponse | null>(null);
  const [intelData, setIntelData] = useState<ArchitectureAnalysisResponse | null>(null);
  const [erData, setErData] = useState<DatabaseSchemaResult | null>(null);
  const [selectedErTable, setSelectedErTable] = useState('');
  const [routesData, setRoutesData] = useState<ApiRouteCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportingGraph, setExportingGraph] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [reindexingGraph, setReindexingGraph] = useState(false);
  const [reindexJobId, setReindexJobId] = useState<string | null>(null);
  const [reindexMessage, setReindexMessage] = useState<string | null>(null);

  // Active Architecture Level Tab (Defaults to Full Repository Topology Graph)
  const [activeTab, setActiveTab] = useState<ArchitectureTab>('full_graph');
  const loaded = useRef(new Set<string>());
  const requestId = useRef(0);
  const loadedRepo = useRef('');

  // Search & Filters for Symbol Tree
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedNode, setSelectedNode] = useState<ArchitectureNode | null>(null);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());

  const loadData = async (repoId: string, tab: ArchitectureTab, force = false) => {
    if (!repoId) return;
    const kind = dataKind(tab);
    const cacheKey = `${repoId}:${kind}`;
    const currentRequest = ++requestId.current;
    if (!force && loaded.current.has(cacheKey)) {
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (kind === 'graph') {
        const graph = await api.repositories.architecture(repoId);
        if (currentRequest !== requestId.current) return;
        setArchData(graph);
        if (graph.nodes.length > 0) {
          const rootNode = graph.nodes.find((n) => n.label === 'Repository') || graph.nodes[0];
          setSelectedNode(rootNode);
          setExpandedNodes(new Set([rootNode.id]));
        }
      } else if (kind === 'analysis') {
        const analysis = await api.intelligence.architecture(repoId);
        if (currentRequest !== requestId.current) return;
        setIntelData(analysis);
      } else if (kind === 'er') {
        const diagram = await api.repositories.erDiagram(repoId);
        if (currentRequest !== requestId.current) return;
        setErData(diagram);
        setSelectedErTable('');
      } else {
        const routes = await api.repositories.routes(repoId);
        if (currentRequest !== requestId.current) return;
        setRoutesData(routes);
      }
      loaded.current.add(cacheKey);
    } catch (err: any) {
      if (currentRequest === requestId.current) setError(err.message || 'Failed to load architecture data');
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (loadedRepo.current !== selectedRepoId) {
      loadedRepo.current = selectedRepoId;
      loaded.current.clear();
      setArchData(null);
      setIntelData(null);
      setErData(null);
      setRoutesData(null);
      setSelectedNode(null);
    }
    loadData(selectedRepoId, activeTab);
    return () => { requestId.current++; };
  }, [selectedRepoId, activeTab]);

  useEffect(() => {
    if (!reindexJobId || !selectedRepoId) return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const status = await api.repositories.status(selectedRepoId);
        if (cancelled) return;
        const latest = status.latest_index_job;
        if (latest?.id === reindexJobId && latest.status === 'completed') {
          setReindexJobId(null);
          setReindexMessage('Indexing completed. Refreshing the architecture graph…');
          await loadData(selectedRepoId, 'full_graph', true);
          setReindexMessage(null);
          return;
        }
        if (latest?.id === reindexJobId && ['failed', 'cancelled'].includes(latest.status || '')) {
          setReindexJobId(null);
          setReindexMessage(latest.error || 'Indexing did not complete. Check Repository Explorer for details.');
          return;
        }
      } catch (cause) {
        if (!cancelled) setReindexMessage(cause instanceof Error ? cause.message : 'Could not check indexing progress.');
      }
      if (!cancelled) timer = window.setTimeout(poll, 3000);
    };
    timer = window.setTimeout(poll, 1500);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [reindexJobId, selectedRepoId]);

  const syncArchitecture = async () => {
    if (!selectedRepoId || loading || reindexingGraph) return;
    setReindexMessage(null);
    if (archData?.graph_state === 'reindex_required') {
      setReindexingGraph(true);
      try {
        const job = await api.repositories.index(selectedRepoId);
        setReindexJobId(job.job_id);
        setReindexMessage(`Repository re-index started (${job.job_id.slice(0, 8)}). The graph will refresh when indexing finishes.`);
      } catch (cause) {
        setReindexMessage(cause instanceof Error ? cause.message : 'Could not start repository indexing.');
      } finally {
        setReindexingGraph(false);
      }
      return;
    }
    await loadData(selectedRepoId, activeTab, true);
  };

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
  const l3View = levelViews.find((l) => l.level === 3);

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
          className={`group flex items-center justify-between py-1.5 px-2.5 rounded-xl cursor-pointer text-xs transition border ${
            isSelected
              ? 'bg-[#26201c] text-[#faf8f4] border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line font-semibold shadow-xs'
              : 'border-transparent hover:bg-[var(--wash)] text-[var(--ink)]'
          }`}
        >
          <div className="flex items-center space-x-1.5 truncate">
            {hasChildren ? (
              <button onClick={(e) => toggleExpand(node.id, e)} className="p-0.5 hover:rm-ink rm-muted">
                {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <span className="w-3.5" />
            )}
            <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${isSelected ? 'bg-white/20 text-current' : 'rm-panel rm-muted border border-[var(--line)]'}`}>
              {node.label.slice(0, 4)}
            </span>
            <span className="truncate">{node.properties?.name || node.properties?.path || node.id.split(':').pop()}</span>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="border-l border-[var(--line)] ml-3">
            {children.map((child) => renderTreeNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const erDefaultTable = erData?.mermaid_er.match(/^\s*(\w+)\s+\S*--\S*\s+\w+\s*:/m)?.[1]
    || erData?.entities[0]?.table_name.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase() || '';
  const erFocus = selectedErTable || (erData && erData.tables_count > 20 ? erDefaultTable : '__all__');
  const erChart = erFocus === '__all__'
    ? erData?.mermaid_er || ''
    : focusedErDiagram(erData?.mermaid_er || '', erFocus);

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Page Title & Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--line)]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight rm-ink flex items-center space-x-2.5 font-mono">
            <GitFork className="w-6 h-6 rm-accent" />
            <span>Architecture &amp; Subsystem Explorer</span>
          </h1>
          <p className="text-sm rm-muted mt-1">
            Hierarchical multi-level model of system architecture, package dependencies, ER schemas, and API routes.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          {activeTab === 'full_graph' && archData && <button
            onClick={async () => {
              setExportingGraph(true);
              setExportError(null);
              try {
                await api.repositories.downloadArchitecture(selectedRepoId);
              } catch (cause) {
                setExportError(cause instanceof Error ? cause.message : 'Could not export architecture.');
              } finally {
                setExportingGraph(false);
              }
            }}
            disabled={exportingGraph}
            className="btn-secondary !py-1.5 !px-3.5 text-xs font-mono"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingGraph ? 'Preparing export…' : 'Export graph JSON'}</span>
          </button>}
          {intelData && (
            <div className="flex items-center space-x-2 px-3 py-1 rm-panel rounded-full border border-[var(--line)] text-xs font-mono shadow-sm">
              <span className="rm-muted" title="Structural heuristic: 100 minus 12 per detected cycle, 8 per layer violation, and 3 per hotspot. Not a security rating.">Structural score:</span>
              <strong className="rm-accent font-bold">{intelData.overall_health_score == null ? 'Unavailable' : intelData.overall_health_score + '/100'}</strong>
            </div>
          )}
          {intelData && <AnalysisProvenanceCard provenance={intelData.provenance} />}
          <button
            onClick={syncArchitecture}
            disabled={loading || reindexingGraph || reindexJobId !== null}
            className="btn-secondary !py-1.5 !px-3.5 text-xs font-mono"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || reindexingGraph || reindexJobId ? 'animate-spin text-[var(--teal)]' : ''}`} />
            <span>{reindexingGraph || reindexJobId ? 'Re-indexing Repository…' : archData?.graph_state === 'reindex_required' ? 'Re-index Repository' : 'Sync Architecture'}</span>
          </button>
        </div>
      </div>
      {exportError && <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{exportError}</p>}
      {reindexMessage && <p role="status" className="text-xs rm-muted">{reindexMessage}</p>}
      {archData?.graph_state === 'indexing' && !reindexMessage && <p role="status" className="text-xs rm-muted">Repository indexing is in progress. Refresh Architecture after it finishes.</p>}
      {archData?.graph_state === 'reindex_required' && activeTab === 'full_graph' && !reindexJobId && <p role="status" className="text-xs rm-muted">This repository has indexed files, but its graph snapshot is missing. Re-index the repository to rebuild it.</p>}

      {archData && activeTab === 'full_graph' && <div className="rm-panel rounded-xl border border-[var(--line)] px-4 py-3 text-xs rm-muted">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>Graph snapshot: <code className="rm-ink">{archData.indexed_commit || 'revision unavailable'}</code></span>
          <span>Index: {archData.index_status?.replace(/_/g, ' ') || 'unavailable'}</span>
          <span>Completed: {archData.indexed_at ? new Date(archData.indexed_at).toLocaleString() : 'time unavailable'}</span>
          {archData.index_job_id && <span>Job: <code className="rm-ink">{archData.index_job_id}</code></span>}
          <span>Metric version: {archData.metric_version || 'unversioned'}</span>
        </div>
        <details className="mt-2">
          <summary className="cursor-pointer font-semibold rm-ink">What these graph counts include</summary>
          <ul className="mt-2 space-y-1 pl-4">
            {Object.entries(archData.metric_definitions || {}).map(([key, metric]) => <li key={key}>
              <strong className="rm-ink">{key.replace(/_/g, ' ')}</strong>: {metric.definition} Unit: {metric.unit || 'count'}.
            </li>)}
            <li>Graph query depth limit: {archData.graph_depth_limit ?? 5}.</li>
          </ul>
        </details>
      </div>}

      {/* Level Navigation Tabs */}
      <div className="glass-surface rounded-2xl p-2 flex flex-wrap items-center gap-1.5 text-xs font-mono">
        <button
          onClick={() => setActiveTab('full_graph')}
          className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
            activeTab === 'full_graph'
              ? 'bg-[#26201c] text-[#faf8f4] border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line font-bold shadow-sm'
              : 'border-transparent rm-muted hover:rm-ink hover:bg-black/5 dark:hover:bg-workspace-active'
          }`}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Full Repository Graph</span>
          {archData && archData.nodes.length > 0 && (
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${activeTab === 'full_graph' ? 'bg-white/20 text-current dark:bg-workspace-surface' : 'rm-panel rm-ink border border-[var(--line)]'}`}>
              {archData.nodes.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('level_overview')}
          className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
            activeTab === 'level_overview'
              ? 'bg-[#26201c] text-[#faf8f4] border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line font-bold shadow-sm'
              : 'border-transparent rm-muted hover:rm-ink hover:bg-black/5 dark:hover:bg-workspace-active'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Level 1: System Overview</span>
        </button>

        <button
          onClick={() => setActiveTab('level_modules')}
          className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
            activeTab === 'level_modules'
              ? 'bg-[#26201c] text-[#faf8f4] border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line font-bold shadow-sm'
              : 'border-transparent rm-muted hover:rm-ink hover:bg-black/5 dark:hover:bg-workspace-active'
          }`}
        >
          <FolderTree className="w-3.5 h-3.5" />
          <span>Level 2: Packages &amp; Modules</span>
        </button>

        <button
          onClick={() => setActiveTab('level_dependencies')}
          className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
            activeTab === 'level_dependencies'
              ? 'bg-[#26201c] text-[#faf8f4] border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line font-bold shadow-sm'
              : 'border-transparent rm-muted hover:rm-ink hover:bg-black/5 dark:hover:bg-workspace-active'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Level 3: Quality &amp; Cycles</span>
          {intelData && intelData.circular_dependencies?.length > 0 && (
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          )}
        </button>

        <button
          onClick={() => setActiveTab('level_symbols')}
          className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
            activeTab === 'level_symbols'
              ? 'bg-[#26201c] text-[#faf8f4] border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line font-bold shadow-sm'
              : 'border-transparent rm-muted hover:rm-ink hover:bg-black/5 dark:hover:bg-workspace-active'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>Level 4: Symbol Hierarchy</span>
        </button>

        <button
          onClick={() => setActiveTab('level_er')}
          className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
            activeTab === 'level_er'
              ? 'bg-[#26201c] text-[#faf8f4] border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line font-bold shadow-sm'
              : 'border-transparent rm-muted hover:rm-ink hover:bg-black/5 dark:hover:bg-workspace-active'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          <span>Database &amp; ER Diagrams</span>
          {erData && erData.tables_count > 0 && (
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${activeTab === 'level_er' ? 'bg-white/20 text-current dark:bg-workspace-surface' : 'rm-panel rm-ink border border-[var(--line)]'}`}>
              {erData.tables_count}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('level_api')}
          className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition border ${
            activeTab === 'level_api'
              ? 'bg-[#26201c] text-[#faf8f4] border-[#26201c] dark:bg-workspace-active dark:text-workspace-ink dark:border-workspace-line font-bold shadow-sm'
              : 'border-transparent rm-muted hover:rm-ink hover:bg-black/5 dark:hover:bg-workspace-active'
          }`}
        >
          <Route className="w-3.5 h-3.5" />
          <span>API Routes &amp; Endpoints</span>
          {routesData && routesData.total_endpoints > 0 && (
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${activeTab === 'level_api' ? 'bg-white/20 text-current dark:bg-workspace-surface' : 'rm-panel rm-ink border border-[var(--line)]'}`}>
              {routesData.total_endpoints}
            </span>
          )}
        </button>
      </div>

      {/* Main Tab Panels */}
      {loading ? (
        <div className="py-24 text-center text-[var(--muted)] text-xs">
          <div className="w-6 h-6 border-2 border-[var(--teal)] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <span>Constructing multi-tier architecture view...</span>
        </div>
      ) : error ? (
        <div className="p-4 rounded-lg bg-rose-950/40 border border-rose-800/40 text-rose-300 text-xs">
          {error}
        </div>
      ) : (
        <div className="space-y-6">
          {/* FULL REPOSITORY TOPOLOGY GRAPH */}
          {activeTab === 'full_graph' && (
            <div className="rm-diagram-frame rm-graph-dark space-y-4">
              <FullRepositoryGraphViewer
                nodes={archData?.nodes || []}
                edges={archData?.edges || []}
                statistics={archData?.statistics}
                repositoryName={archData?.repository_id}
                onOpenFile={onOpenFile}
              />
            </div>
          )}

          {/* LEVEL 1: SYSTEM OVERVIEW */}
          {activeTab === 'level_overview' && (
            <div className="space-y-4">
              <div className="rm-diagram-card">
                <h3 className="text-base font-bold rm-ink mb-1">Level 1: System Overview</h3>
                <p className="text-xs rm-muted mb-4">
                  Visual representation of decoupled architectural tiers: UI Presentation, API Gateway, Intelligence Core, and Storage.
                </p>
                <SpatialDiagram>
                  <MermaidViewer chart={l1View?.mermaid_diagram || ''} title="Level 1: System Architecture Overview" defaultShowLegend={false} />
                </SpatialDiagram>
              </div>
            </div>
          )}

          {/* LEVEL 2: PACKAGES & MODULES */}
          {activeTab === 'level_modules' && (
            <div className="space-y-4">
              <div className="rm-diagram-card">
                <h3 className="text-base font-bold rm-ink mb-1">Level 2: Package Boundaries & Subsystem Graph</h3>
                <p className="text-xs rm-muted mb-4">
                  Dependency flow between major Python packages and service modules.
                </p>
                <SpatialDiagram>
                  <MermaidViewer chart={l2View?.mermaid_diagram || ''} title="Level 2: Package Boundaries & Dependencies" />
                </SpatialDiagram>
              </div>

              {intelData?.modules && (
                <div className="vercel-card p-6">
                  <h3 className="text-base font-bold rm-ink mb-3">Module Centrality & Coupling Metrics</h3>
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--line)] rm-muted font-semibold uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="py-2.5 px-3">Module / Component</th>
                          <th className="py-2.5 px-3">In-Degree (Ca)</th>
                          <th className="py-2.5 px-3">Out-Degree (Ce)</th>
                          <th className="py-2.5 px-3">Coupling Score</th>
                          <th className="py-2.5 px-3">Instability (I)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)] font-mono text-xs">
                        {intelData.modules.slice(0, 20).map((m: any, idx: number) => (
                          <tr key={idx} className="hover:bg-[var(--wash)]">
                            <td className="py-2 px-3 rm-ink font-sans font-medium">{m.name}</td>
                            <td className="py-2 px-3 rm-muted">{m.in_degree}</td>
                            <td className="py-2 px-3 rm-muted">{m.out_degree}</td>
                            <td className="py-2 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                m.coupling_score >= 12 ? 'bg-amber-500/15 text-amber-700 border border-amber-500/30' : 'rm-panel rm-ink border border-[var(--line)]'
                              }`}>
                                {m.coupling_score}
                              </span>
                            </td>
                            <td className="py-2 px-3 rm-muted">{m.instability ?? 'N/A'}</td>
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
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="vercel-card p-5">
                  <span className="text-xs rm-muted font-semibold uppercase tracking-wider">Circular Cycles</span>
                  <div className="text-2xl font-bold rm-ink mt-1">
                    {intelData?.circular_dependencies?.length || 0}
                  </div>
                  <span className="text-xs rm-muted">Mutual import loops</span>
                </div>

                <div className="vercel-card p-5">
                  <span className="text-xs rm-muted font-semibold uppercase tracking-wider">Coupling Hotspots</span>
                  <div className="text-2xl font-bold rm-ink mt-1">
                    {intelData?.hotspots?.length || 0}
                  </div>
                  <span className="text-xs rm-muted">Components degree &ge; 12</span>
                </div>

                <div className="vercel-card p-5">
                  <span className="text-xs rm-muted font-semibold uppercase tracking-wider">Layer Violations</span>
                  <div className="text-2xl font-bold rm-ink mt-1">
                    {intelData?.layer_violations?.length || 0}
                  </div>
                  <span className="text-xs rm-muted">Forbidden upward imports</span>
                </div>
              </div>

              {/* Actionable Recommendations */}
              {intelData?.recommendations && intelData.recommendations.length > 0 && (
                <div className="vercel-card p-6">
                  <h3 className="text-base font-bold rm-ink mb-3 flex items-center space-x-2">
                    <ShieldAlert className="w-4 h-4 rm-accent" />
                    <span>Evidence-Backed Architectural Recommendations</span>
                  </h3>
                  <div className="space-y-3">
                    {intelData.recommendations.map((rec: any) => (
                      <div key={rec.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <span className="font-semibold text-slate-700 dark:text-workspace-secondary text-xs font-mono">[{rec.id}]</span>
                            <span className="text-xs font-bold text-slate-900 dark:text-workspace-ink">{rec.title}</span>
                          </div>
                          <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-full font-semibold ${
                            rec.severity === 'high' ? 'bg-rose-50 text-rose-700 dark:bg-workspace-surface dark:text-workspace-error border border-rose-200 dark:border-workspace-line' : 'bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border border-amber-200 dark:border-workspace-line'
                          }`}>
                            {rec.severity}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-workspace-secondary">{rec.problem}</p>
                        <div className="p-3 rounded-xl bg-white dark:bg-workspace-surface border border-slate-200 dark:border-workspace-line text-xs text-slate-800 dark:text-workspace-ink font-sans shadow-xs">
                          <strong>Recommended Action:</strong> {rec.suggested_action}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center space-x-4">
                          <span><strong>Benefit:</strong> {rec.expected_benefit}</span>
                          <span><strong>Effort:</strong> {rec.effort_category}</span>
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
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column: Tree Browser */}
              <div className="vercel-card p-4 flex flex-col h-[600px]">
                <div className="mb-3 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      placeholder="Filter symbols, files, classes..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-workspace-ink focus:outline-none focus:ring-2 focus:ring-slate-400"
                    />
                  </div>
                  <div className="flex items-center space-x-1 text-xs">
                    {['ALL', 'MODULE', 'FILE', 'CLASS', 'FUNCTION'].map((type) => (
                      <button
                        key={type}
                        onClick={() => setTypeFilter(type)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition ${
                          typeFilter === type
                            ? 'bg-[#26201c] text-[#faf8f4] border border-[#26201c] dark:bg-workspace-surface dark:text-workspace-ink dark:border-workspace-line shadow-xs'
                            : 'rm-muted hover:bg-[var(--wash)]'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto space-y-0.5 pr-1">
                  {rootNodes.map((root) => renderTreeNode(root))}
                </div>
              </div>

              {/* Right Column: Node Details & Edges */}
              <div className="lg:col-span-2 vercel-card p-6 h-[600px] overflow-y-auto space-y-5">
                {selectedNode ? (
                  <>
                    <div className="border-b border-slate-100 dark:border-workspace-line pb-4">
                      <div className="flex items-center space-x-2">
                        <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 dark:bg-workspace-raised dark:text-workspace-ink border border-slate-200 dark:border-workspace-line font-semibold">
                          {selectedNode.label}
                        </span>
                        <h2 className="text-base font-bold text-slate-900 dark:text-workspace-ink truncate font-mono">
                          {selectedNode.properties?.name || selectedNode.properties?.path || selectedNode.id}
                        </h2>
                      </div>
                      {selectedNode.properties?.qualified_name && (
                        <p className="text-xs text-slate-500 font-mono mt-1">
                          {selectedNode.properties.qualified_name}
                        </p>
                      )}
                    </div>

                    {/* Properties */}
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">Node Properties</h4>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        {Object.entries(selectedNode.properties || {}).map(([k, v]) => (
                          <div key={k} className="p-2.5 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line">
                            <span className="text-slate-400 block text-[10px] uppercase font-sans font-medium">{k}</span>
                            <span className="text-slate-900 dark:text-workspace-ink truncate block font-bold">{String(v)}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Incoming / Outgoing Connections */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                          Incoming Dependencies ({incomingEdges.length})
                        </h4>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {incomingEdges.map((e, idx) => (
                            <div key={idx} className="p-2.5 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line text-xs">
                              <span className="text-slate-400 font-mono text-[10px] block">{e.edge.relationship} from</span>
                              <span className="text-slate-800 dark:text-workspace-ink truncate block font-mono font-medium">{e.neighbor?.properties?.name || e.edge.source_id.split(':').pop()}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                          Outgoing Dependencies ({outgoingEdges.length})
                        </h4>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {outgoingEdges.map((e, idx) => (
                            <div key={idx} className="p-2.5 rounded-xl bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line text-xs">
                              <span className="text-slate-400 font-mono text-[10px] block">{e.edge.relationship} to</span>
                              <span className="text-slate-800 dark:text-workspace-ink truncate block font-mono font-medium">{e.neighbor?.properties?.name || e.edge.target_id.split(':').pop()}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="py-24 text-center text-slate-400 text-xs">
                    Select a symbol or component in the tree to inspect its dependencies and properties.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* LEVEL 5: DATABASE & ER DIAGRAMS */}
          {activeTab === 'level_er' && (
            <div className="space-y-5">
              <div className="rm-diagram-card">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
                      <Database className="w-4 h-4 text-blue-500 dark:text-workspace-accent" />
                      <span>Database & Entity-Relationship (ER) Diagram</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-workspace-secondary mt-0.5">
                      Extracted from migrations, SQLAlchemy / ORM models, and foreign key constraints with cardinalities.
                    </p>
                  </div>
                  {erData && (
                    <div className="flex items-center space-x-2">
                      <span className="rm-schema-count">
                        {erData.tables_count} tables
                      </span>
                      <span className="rm-schema-count">
                        {erData.relationships_count} relationships
                      </span>
                    </div>
                  )}
                </div>

                {erData && erData.tables_count > 20 && (
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-xs rm-muted">
                    <label htmlFor="er-table-focus" className="font-semibold rm-ink">Focus on a table</label>
                    <select id="er-table-focus" value={erFocus} onChange={event => setSelectedErTable(event.target.value)}
                      className="max-w-full rounded-lg border border-[var(--line)] bg-[var(--solid)] px-3 py-2 rm-ink">
                      {erData.entities.map(entity => {
                        const key = entity.table_name.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
                        return <option key={entity.table_name} value={key}>{entity.table_name}</option>;
                      })}
                      <option value="__all__">All {erData.tables_count} tables (overview)</option>
                    </select>
                    <span>Showing this table and its direct relationships. Choose All tables for the complete diagram.</span>
                  </div>
                )}
                <SpatialDiagram>
                  <MermaidViewer chart={erChart} title="Database Relational ER Diagram" defaultShowLegend={false} />
                </SpatialDiagram>
              </div>

              {/* Data Dictionary */}
              {erData?.entities && erData.entities.length > 0 && (
                <div className="vercel-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold rm-ink">Discovered Relational Entities & Data Dictionary</h3>
                      <p className="text-xs rm-muted mt-0.5">Physical table schemas, attribute data types, and primary/foreign key mappings.</p>
                    </div>
                    <span className="text-xs font-mono rm-accent">
                      {erData.entities.length} entities discovered
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {erData.entities.map((ent) => (
                      <div key={ent.table_name} className="p-4 rounded-xl rm-panel border border-[var(--line)] space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold rm-ink font-mono">{ent.table_name}</span>
                          <span className="text-[10px] rm-accent font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/20">
                            {ent.is_association_table ? 'junction table' : `class ${ent.class_name}`}
                          </span>
                        </div>
                        <div className="text-[11px] rm-muted font-mono truncate">{ent.file_path}</div>
                        <div className="divide-y divide-slate-200 dark:divide-workspace-line pt-1">
                          {ent.columns.map((c) => (
                            <div key={c.name} className="py-1 flex items-center justify-between text-[11px] font-mono">
                              <span className="text-slate-700 dark:text-workspace-secondary font-medium">{c.name}</span>
                              <div className="space-x-1.5 text-[10px] flex items-center">
                                <span className="text-slate-500 dark:text-workspace-secondary">{c.data_type}</span>
                                {c.primary_key && <span className="px-1 py-0.2 rounded bg-amber-500/10 text-amber-600 dark:text-workspace-warning font-bold border border-amber-500/20">PK</span>}
                                {c.foreign_key && <span className="px-1 py-0.2 rounded bg-blue-500/10 text-blue-600 dark:text-workspace-accent border border-blue-500/20">FK &rarr; {c.foreign_key}</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* LEVEL 6: API ROUTES & WORKFLOWS */}
          {activeTab === 'level_api' && (
            <div className="space-y-5">
              <div className="rm-diagram-card">
                <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink mb-1 flex items-center space-x-2">
                  <Route className="w-4 h-4 text-slate-700 dark:text-workspace-secondary" />
                  <span>Request Execution Workflow Sequence Diagram</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-workspace-secondary mb-4">
                  Representative trace of client HTTP invocation, router validation, service dispatch, and database reads/writes.
                </p>
                <SpatialDiagram>
                  <MermaidViewer chart={routesData?.workflow_sequence_diagram || ''} title="API Route Sequence & Service Workflow" defaultShowLegend={false} />
                </SpatialDiagram>
              </div>

              {/* API Endpoints Catalog */}
              {routesData?.endpoints && routesData.endpoints.length > 0 && (
                <div className="vercel-card p-6">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink mb-3">
                    Discovered API Endpoints ({routesData.total_endpoints})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-workspace-line text-slate-500 font-sans font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Method</th>
                          <th className="py-2.5 px-3">Route Path</th>
                          <th className="py-2.5 px-3">Handler Function</th>
                          <th className="py-2.5 px-3">Source File</th>
                          <th className="py-2.5 px-3">DB Access</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-workspace-line font-mono text-[11.5px]">
                        {routesData.endpoints.map((ep, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-workspace-raised transition">
                            <td className="py-2 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                ep.method === 'GET' ? 'bg-emerald-50 text-emerald-700 dark:bg-workspace-surface dark:text-workspace-success border border-emerald-200 dark:border-workspace-line' :
                                ep.method === 'POST' ? 'bg-slate-100 text-slate-800 dark:bg-workspace-raised dark:text-workspace-ink border border-slate-200 dark:border-workspace-line' :
                                ep.method === 'DELETE' ? 'bg-rose-50 text-rose-700 dark:bg-workspace-surface dark:text-workspace-error border border-rose-200 dark:border-workspace-line' :
                                'bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border border-amber-200 dark:border-workspace-line'
                              }`}>
                                {ep.method}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-slate-900 dark:text-workspace-ink font-semibold">{ep.path}</td>
                            <td className="py-2 px-3 text-slate-600 dark:text-workspace-secondary font-sans">{ep.handler_name}</td>
                            <td className="py-2 px-3 text-slate-400">{ep.file_path}:{ep.start_line}</td>
                            <td className="py-2 px-3">
                              {ep.reads_writes_db ? (
                                <span className="text-amber-600 font-semibold text-[10px]">Read/Write</span>
                              ) : (
                                <span className="text-slate-400 text-[10px]">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ArchitectureExplorer;
