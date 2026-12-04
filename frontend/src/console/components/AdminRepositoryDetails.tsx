import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronDown, Code2, FileCode, GitBranch, Layers, Network, Search } from 'lucide-react';
import { api } from '../services/api';
import type { RepositoryItem, RepositorySummary, RepositoryFileItem, RepositoryArchitectureResponse, ApiRouteCatalog, DatabaseSchemaResult, ArchitectureNode } from '../types';
import type { WorkspaceSource } from './RepositorySource';
import { RepositoryGitActivity } from './RepositoryGitActivity';
import './admin-repository-details.css';

const FullRepositoryGraphViewer = lazy(() => import('./FullRepositoryGraphViewer').then(module => ({ default: module.FullRepositoryGraphViewer })));

interface Props { repo: RepositoryItem; refreshKey?: number }
type Tab = 'overview' | 'files' | 'symbols' | 'languages' | 'diagnostics' | 'architecture' | 'interfaces' | 'activity' | 'changes';
type IndexStatus = Awaited<ReturnType<typeof api.repositories.status>>;
interface Snapshot {
  summary?: RepositorySummary; files?: RepositoryFileItem[]; graph?: RepositoryArchitectureResponse;
  routes?: ApiRouteCatalog; schema?: DatabaseSchemaResult; status?: IndexStatus; errors: string[];
}
const tabs: Array<[Tab, string]> = [['overview', 'Overview'], ['files', 'Files'], ['symbols', 'Symbols'], ['languages', 'Languages'], ['diagnostics', 'Diagnostics'], ['architecture', 'Architecture'], ['interfaces', 'API & data'], ['activity', 'Git activity'], ['changes', 'Git changes']];
const formatDate = (value?: string) => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleString() : 'Not recorded';
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Unable to load this section.';
const pretty = (value: unknown) => JSON.stringify(value, null, 2);
function origin(value?: string) {
  if (!value) return 'Not recorded';
  try { const url = new URL(value); if (url.username || url.password) { url.username = ''; url.password = ''; } return url.toString(); } catch { return value; }
}
function Empty({ children }: { children: React.ReactNode }) { return <p className="ard-empty">{children}</p>; }
function RawDetails({ value, label = 'View all metadata' }: { value: unknown; label?: string }) { return <details className="ard-raw"><summary>{label}<ChevronDown size={13}/></summary><pre>{pretty(value)}</pre></details>; }
function Metric({ label, value }: { label: string; value: number | string | undefined }) { return <div><strong>{value === undefined ? '—' : typeof value === 'number' ? value.toLocaleString() : value}</strong><span>{label}</span></div>; }

// A new repository gets an independent inspector so a late request cannot display
// the previous repository's source or selection inside the next repository.
export function AdminRepositoryDetails({ repo, refreshKey = 0 }: Props) {
  return <RepositoryDetailsBody key={repo.id} repo={repo} refreshKey={refreshKey}/>;
}

function RepositoryDetailsBody({ repo, refreshKey = 0 }: Props) {
  const [tab, setTab] = useState<Tab>('overview');
  const [snapshot, setSnapshot] = useState<Snapshot>({ errors: [] });
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const [openFile, setOpenFile] = useState('');
  const [graphView, setGraphView] = useState<'graph' | 'nodes' | 'edges'>('graph');
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setSnapshot({ errors: [] });
    Promise.allSettled([
      api.repositories.summary(repo.id), api.repositories.files(repo.id), api.repositories.architecture(repo.id),
      api.repositories.routes(repo.id), api.repositories.erDiagram(repo.id), api.repositories.status(repo.id),
    ]).then(([summary, files, graph, routes, schema, status]) => {
      if (cancelled) return;
      const results = [summary, files, graph, routes, schema, status];
      const names = ['Summary', 'Files', 'Architecture and symbols', 'API routes', 'Data models', 'Index status'];
      setSnapshot({
        summary: summary.status === 'fulfilled' ? summary.value : undefined,
        files: files.status === 'fulfilled' ? files.value.files : undefined,
        graph: graph.status === 'fulfilled' ? graph.value : undefined,
        routes: routes.status === 'fulfilled' ? routes.value : undefined,
        schema: schema.status === 'fulfilled' ? schema.value : undefined,
        status: status.status === 'fulfilled' ? status.value : undefined,
        errors: results.flatMap((result, i) => result.status === 'rejected' ? [`${names[i]}: ${errorMessage(result.reason)}`] : []),
      });
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [repo.id, refreshKey, retry]);
  const { summary, graph, routes, schema, status } = snapshot;
  const files = snapshot.files ?? [];
  const needle = query.trim().toLowerCase();
  const matches = (value: unknown) => !needle || JSON.stringify(value).toLowerCase().includes(needle);
  const filteredFiles = files.filter(file => matches([file.path, file.language, file.file_type]));
  const symbols = useMemo(() => graph?.nodes.filter(node => node.properties.symbol_type || ['Function', 'Class', 'Method', 'Symbol'].includes(node.label)) ?? [], [graph]);
  const filteredSymbols = symbols.filter(matches);
  const nodes = graph?.nodes.filter(matches) ?? [];
  const edges = graph?.edges.filter(matches) ?? [];
  const languageEntries = Object.entries(summary?.language_distribution ?? repo.language_distribution ?? {});
  const languageTotal = languageEntries.reduce((total, [, value]) => total + value, 0);
  const diagnosticFiles = files.filter(file => file.parse_error);
  const showSearch = ['files', 'symbols', 'interfaces'].includes(tab) || (tab === 'architecture' && graphView !== 'graph');
  const changeTab = (next: Tab) => { setTab(next); setQuery(''); setLimit(40); };
  const showMore = (count: number) => count > limit && <button className="ard-more" onClick={() => setLimit(value => value + 40)}>Show next {Math.min(40, count - limit)} of {count.toLocaleString()}</button>;
  return <div className="admin-repository-details">
    <nav className="ard-tabs" aria-label="Repository details" role="tablist">{tabs.map(([id, label]) => <button role="tab" id={`ard-tab-${id}`} aria-selected={tab === id} aria-controls={`ard-panel-${id}`} key={id} onClick={() => changeTab(id)}>{label}</button>)}</nav>
    {loading && <div className="ard-loading" role="status">Loading repository details…</div>}
    {!!snapshot.errors.length && <div className="ard-errors" role="alert"><strong>Some repository details could not load.</strong>{snapshot.errors.map(message => <p key={message}>{message}</p>)}<button onClick={() => setRetry(value => value + 1)}>Retry details</button></div>}
    <section className="ard-content" role="tabpanel" id={`ard-panel-${tab}`} aria-labelledby={`ard-tab-${tab}`}>
      {showSearch && <label className="ard-search"><Search size={15}/><input type="search" value={query} onChange={event => { setQuery(event.target.value); setLimit(40); }} placeholder={`Search ${tab === 'interfaces' ? 'routes and data models' : tab}`} aria-label={`Search repository ${tab}`}/></label>}
      {tab === 'overview' && <>
        <div className="ard-section-heading"><Layers size={16}/><h3>Repository at a glance</h3><span>{status?.status ?? repo.status}</span></div>
        <div className="ard-metrics"><Metric label="Files" value={summary?.file_count ?? repo.file_count}/><Metric label="Symbols" value={summary?.symbol_count ?? repo.symbol_count}/><Metric label="Modules" value={summary?.module_count}/><Metric label="Test files" value={summary?.test_file_count}/></div>
        {repo.description && <p className="ard-description">{repo.description}</p>}
        <dl className="ard-metadata">
          <div><dt>Branch</dt><dd>{repo.branch || 'Not recorded'}</dd></div>
          <div><dt>Source</dt><dd>{repo.source}</dd></div>
          <div><dt>Repository ID</dt><dd><code>{repo.id}</code></dd></div>
          <div><dt>Remote URL</dt><dd><code>{origin(repo.url)}</code></dd></div>
          <div><dt>Local checkout</dt><dd><code>{repo.path || 'Not recorded'}</code></dd></div>
          <div><dt>Indexed commit</dt><dd><code>{summary?.last_indexed_commit || repo.last_indexed_commit || 'Not indexed'}</code></dd></div>
          <div><dt>Registered</dt><dd>{formatDate(repo.created_at)}</dd></div>
          <div><dt>Updated</dt><dd>{formatDate(repo.updated_at)}</dd></div>
          <div><dt>Credential</dt><dd>{repo.has_access_token ? 'Configured · secret hidden' : 'Not configured'}</dd></div>
          {status?.pipeline && Object.entries({index:'Indexing',architecture:'Architecture analysis',bug:'Bug investigation',proposal:'Proposed changes',verification:'Verification'}).map(([key,label]) =>
            <div key={key}><dt>{label}</dt><dd>{status.pipeline?.[key] || 'No recorded result'}</dd></div>)}
          <div><dt>Latest index job</dt><dd>{status?.latest_job?.status || 'No job recorded'}</dd></div>
        </dl>
        {!!summary?.dependency_hotspots.length && <article className="ard-card"><h4>Dependency hotspots</h4>{summary.dependency_hotspots.map(path => <code className="ard-block" key={path}>{path}</code>)}</article>}
        {status?.latest_job && <RawDetails value={status.latest_job} label="Latest indexing job"/>}
      </>}
      {tab === 'files' && <>
        <p className="ard-count">{filteredFiles.length.toLocaleString()} of {files.length.toLocaleString()} indexed files · select a file to read its current source</p>
        {filteredFiles.slice(0, limit).map(file => <article className="ard-card ard-file" key={file.id}>
          <button className="ard-file-toggle" aria-expanded={openFile === file.path} onClick={() => setOpenFile(openFile === file.path ? '' : file.path)}><FileCode size={15}/><strong>{file.path}</strong><ChevronDown size={14}/></button>
          <div className="ard-file-summary"><span>{file.language || file.file_type}</span><span>{file.line_count.toLocaleString()} lines</span><span>{file.symbol_count.toLocaleString()} symbols</span>{file.parse_error && <span className="ard-bad">Parse error</span>}</div>
          {openFile === file.path && <>
            <dl className="ard-metadata"><div><dt>Size</dt><dd>{file.size_bytes.toLocaleString()} bytes</dd></div><div><dt>Indexed</dt><dd>{formatDate(file.created_at)}</dd></div><div><dt>Indexed commit</dt><dd><code>{file.indexed_at_commit || 'Not recorded'}</code></dd></div></dl>
            {file.parse_error && <p className="ard-errors">{file.parse_error}</p>}
            <FileSource key={`${repo.id}:${file.path}:${refreshKey}`} repoId={repo.id} file={file.path}/>
            <details className="ard-raw"><summary>Indexed symbols in this file<ChevronDown size={13}/></summary>{symbols.filter(node => node.id.includes(`:${file.path}:`) || node.properties.file_path === file.path).map(node => <SymbolCard key={node.id} node={node}/>)}{!symbols.some(node => node.id.includes(`:${file.path}:`) || node.properties.file_path === file.path) && <Empty>No symbols indexed for this file.</Empty>}</details>
          </>}
        </article>)}
        {!loading && !filteredFiles.length && <Empty>{files.length ? 'No files match your search.' : 'No indexed files available. Run Scan to index this repository.'}</Empty>}{showMore(filteredFiles.length)}
      </>}
      {tab === 'symbols' && <><p className="ard-count">{filteredSymbols.length.toLocaleString()} indexed symbols</p>{filteredSymbols.slice(0, limit).map(node => <SymbolCard key={node.id} node={node}/>)}{!loading && !filteredSymbols.length && <Empty>No matching symbols found in the repository index.</Empty>}{showMore(filteredSymbols.length)}</>}
      {tab === 'languages' && <><div className="ard-section-heading"><Code2 size={16}/><h3>Indexed language distribution</h3></div>{languageEntries.map(([language, count]) => <div className="ard-language" key={language}><div><strong>{language}</strong><span>{count.toLocaleString()} files</span></div><progress max={languageTotal || 1} value={count} aria-label={`${language}: ${count} files`}/></div>)}{!languageEntries.length && <Empty>No language data available yet.</Empty>}</>}
      {tab === 'diagnostics' && <>
        <div className="ard-metrics"><Metric label="Parse errors" value={summary?.parse_errors}/><Metric label="Index state" value={status?.status ?? repo.status}/></div>
        {repo.index_errors?.map((message, index) => <p className="ard-errors" key={index}><AlertCircle size={14}/>{message}</p>)}
        {diagnosticFiles.map(file => <article key={file.id} className="ard-card"><strong>{file.path}</strong><pre className="ard-code">{file.parse_error}</pre></article>)}
        {status?.latest_job?.error && <p className="ard-errors">{status.latest_job.error}</p>}
        {!loading && snapshot.files && !diagnosticFiles.length && !repo.index_errors?.length && !status?.latest_job?.error && <Empty>No parser or index errors are recorded for this snapshot.</Empty>}
        {status?.latest_job && <RawDetails value={status.latest_job} label="Inspect index job details"/>}
      </>}
      {tab === 'architecture' && <>
        <div className="ard-metrics"><Metric label="Nodes" value={graph?.statistics.total_nodes}/><Metric label="Relationships" value={graph?.statistics.total_edges}/></div>
        <div className="ard-segment"><button aria-pressed={graphView === 'graph'} onClick={() => setGraphView('graph')}>Graph</button><button aria-pressed={graphView === 'nodes'} onClick={() => { setGraphView('nodes'); setLimit(40); }}>Nodes</button><button aria-pressed={graphView === 'edges'} onClick={() => { setGraphView('edges'); setLimit(40); }}>Relationships</button></div>
        {graphView === 'graph' && graph && <div className="dark rm-diagram-frame ard-graph"><Suspense fallback={<p role="status" className="ard-count">Opening architecture graph…</p>}><FullRepositoryGraphViewer nodes={graph.nodes} edges={graph.edges} statistics={graph.statistics} repositoryName={repo.name}/></Suspense></div>}
        {graphView !== 'graph' && <><p className="ard-count">{(graphView === 'nodes' ? nodes : edges).length.toLocaleString()} matching records</p>
        {graphView === 'nodes' ? nodes.slice(0, limit).map(node => <article className="ard-card" key={node.id}><div className="ard-section-heading"><Network size={14}/><strong>{node.properties.name || node.properties.path || node.label}</strong><span>{node.label}</span></div><code className="ard-block">{node.id}</code><RawDetails value={node.properties}/></article>) : edges.slice(0, limit).map((edge, index) => <article className="ard-card" key={`${edge.source_id}:${edge.target_id}:${index}`}><span className="ard-tag">{edge.relationship}</span><code className="ard-block">{edge.source_id}</code><span aria-hidden="true">↓</span><code className="ard-block">{edge.target_id}</code><RawDetails value={edge.properties}/></article>)}{showMore(graphView === 'nodes' ? nodes.length : edges.length)}</>}
        {!loading && !graph && <Empty>No architecture data is available.</Empty>}
        {graph && <RawDetails value={graph.statistics} label="All graph statistics"/>}
      </>}
      {tab === 'interfaces' && <>
        <h3 className="ard-subheading">API routes ({routes?.total_endpoints ?? '—'})</h3>
        {routes?.endpoints.filter(matches).map((endpoint, index) => <article className="ard-card" key={`${endpoint.method}:${endpoint.path}:${index}`}><div className="ard-route"><span className="ard-tag">{endpoint.method}</span><code>{endpoint.path}</code></div><p>{endpoint.summary || endpoint.docstring || 'No route description recorded.'}</p><dl className="ard-metadata"><div><dt>Handler</dt><dd>{endpoint.handler_name}</dd></div><div><dt>Source</dt><dd>{endpoint.file_path}:{endpoint.start_line}–{endpoint.end_line}</dd></div><div><dt>Response</dt><dd>{endpoint.response_model || 'Not declared'}</dd></div><div><dt>Parameters</dt><dd>{endpoint.parameters.join(', ') || 'None detected'}</dd></div><div><dt>Tags</dt><dd>{endpoint.tags.join(', ') || 'None'}</dd></div><div><dt>Services</dt><dd>{endpoint.calls_services.join(', ') || 'None detected'}</dd></div><div><dt>Database access</dt><dd>{endpoint.reads_writes_db ? 'Detected' : 'Not detected'}</dd></div></dl></article>)}
        {!loading && !routes?.endpoints.filter(matches).length && <Empty>No matching API routes in this index.</Empty>}
        <h3 className="ard-subheading">Data models ({schema?.tables_count ?? '—'})</h3>
        {schema?.entities.filter(matches).map(entity => <article className="ard-card" key={`${entity.file_path}:${entity.class_name}`}><h4>{entity.class_name}</h4><code className="ard-block">{entity.file_path}</code><p>Indexed table name: {entity.table_name}{entity.is_association_table ? ' · association table' : ''}</p>{entity.docstring && <p>{entity.docstring}</p>}<div className="ard-table-wrap"><table><thead><tr><th>Field</th><th>Type</th><th>Constraints</th></tr></thead><tbody>{entity.columns.map(column => <tr key={column.name}><td>{column.name}</td><td>{column.data_type}</td><td>{[column.primary_key && 'PK', column.nullable && 'nullable', column.unique && 'unique', column.foreign_key && `FK ${column.foreign_key}`].filter(Boolean).join(' · ') || '—'}</td></tr>)}</tbody></table></div>{entity.relationships.map(relation => <p key={relation.name}>{relation.name} → {relation.target_entity} ({relation.cardinality}){relation.back_populates ? ` · ${relation.back_populates}` : ''}</p>)}</article>)}
        {!loading && !schema?.entities.filter(matches).length && <Empty>No matching data models in this index.</Empty>}
        {schema?.mermaid_er && <details className="ard-raw"><summary>Schema diagram source<ChevronDown size={13}/></summary><pre>{schema.mermaid_er}</pre></details>}
      </>}
      {tab === 'activity' && <RepositoryGitActivity key={`${repo.id}:${refreshKey}`} repo={repo}/>}
      {tab === 'changes' && <GitChanges key={`${repo.id}:${refreshKey}`} repoId={repo.id}/>}
    </section>
  </div>;
}

function SymbolCard({ node }: { node: ArchitectureNode }) {
  return <article className="ard-card"><div className="ard-section-heading"><Code2 size={14}/><strong>{node.properties.qualified_name || node.properties.name || node.label}</strong><span>{node.properties.symbol_type || node.label}</span></div>{node.properties.signature && <code className="ard-block">{node.properties.signature}</code>}<small>{node.properties.language || 'Unknown language'} · lines {node.properties.start_line ?? '—'}–{node.properties.end_line ?? '—'}</small>{node.properties.docstring && <p className="ard-description">{node.properties.docstring}</p>}<RawDetails value={{ id: node.id, ...node.properties }}/></article>;
}

function FileSource({ repoId, file }: { repoId: string; file: string }) {
  const [result, setResult] = useState<WorkspaceSource | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setResult(null); setError('');
    api.repositories.workspace(repoId, file, 'working', 'source').then(value => { if (!cancelled) setResult(value); }).catch(reason => { if (!cancelled) setError(errorMessage(reason)); });
    return () => { cancelled = true; };
  }, [repoId, file]);
  return <div className="ard-source">{error ? <p className="ard-errors">{error}</p> : !result ? <p role="status" className="ard-count">Reading source from checkout…</p> : <><span className="ard-count">Current source · {result.file || file}</span>{result.message && <p className="ard-count">{result.message}</p>}<pre className="ard-code" tabIndex={0} aria-label={`Source of ${file}`}>{result.content || '(Empty file or no text content returned.)'}</pre></>}</div>;
}

function GitChanges({ repoId }: { repoId: string }) {
  const [mode, setMode] = useState('working');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<WorkspaceSource | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setResult(null); setError('');
    api.repositories.workspace(repoId, '', mode, 'diff').then(value => { if (!cancelled) setResult(value); }).catch(reason => { if (!cancelled) setError(errorMessage(reason)); });
    return () => { cancelled = true; };
  }, [repoId, mode, revision]);
  return <><div className="ard-section-heading"><GitBranch size={16}/><h3>Current Git changes</h3></div><div className="ard-git-toolbar"><label>Change source<select value={mode} onChange={event => setMode(event.target.value)}><option value="working">Unstaged + untracked</option><option value="staged">Staged</option></select></label><button onClick={() => setRevision(value => value + 1)}>Refresh from disk</button></div>{error ? <p className="ard-errors" role="alert">{error}</p> : !result ? <p role="status" className="ard-count">Reading Git changes…</p> : <>{result.message && <p className="ard-count">{result.message}</p>}{result.diff ? <pre className="ard-code" tabIndex={0} aria-label="Repository Git diff">{result.diff}</pre> : <Empty>{result.is_git ? 'No changes in this selection.' : 'This checkout has no Git history available.'}</Empty>}</>}</>;
}
