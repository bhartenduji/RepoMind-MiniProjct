import { useEffect, useState } from 'react';
import { ArrowUpRight, GitCommitHorizontal, RefreshCw, Users } from 'lucide-react';
import { api } from '../services/api';
import type { RepositoryGitInsights, RepositoryItem } from '../types';

const dateLabel = (value?: string | null) => value && !Number.isNaN(Date.parse(value))
  ? new Date(value).toLocaleString() : 'Not recorded';

function githubCommitUrl(remote: string | undefined, sha: string) {
  if (!remote) return '';
  try {
    const url = new URL(remote);
    if (url.hostname.toLowerCase() !== 'github.com') return '';
    const path = url.pathname.replace(/\.git\/?$/, '').replace(/\/$/, '');
    return `https://github.com${path}/commit/${sha}`;
  } catch { return ''; }
}

export function RepositoryGitActivity({ repo }: { repo: RepositoryItem }) {
  const [result, setResult] = useState<RepositoryGitInsights | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api.repositories.gitInsights(repo.id).then(data => {
      if (!cancelled) setResult(data);
    }).catch(reason => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'Could not read Git history.');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [repo.id, revision]);

  return <div className="ard-activity">
    <div className="ard-activity-heading"><div><span className="ard-eyebrow">{result?.source === 'github_api' ? 'LIVE GITHUB HISTORY' : 'LIVE CHECKOUT HISTORY'}</span><h3>Contributors & commits</h3><p>{result?.source === 'github_api' ? 'Read from the connected GitHub repository.' : 'Read from the selected repository’s Git history.'}</p></div><button onClick={() => setRevision(value => value + 1)} disabled={loading}><RefreshCw size={14}/>Refresh Git data</button></div>
    {loading && <p className="ard-count" role="status">Reading commits and contributor history…</p>}
    {error && <p className="ard-errors" role="alert">{error}</p>}
    {!loading && !error && result && !result.is_git_repository && <p className="ard-empty">No Git checkout is available for this repository. Index or reconnect it to view its contributors and commits.</p>}
    {!loading && !error && result?.is_git_repository && <>
      {result.github && <section className="ard-github-card"><div><span className="ard-eyebrow">GITHUB REPOSITORY</span><h4>{result.github.full_name || repo.name}</h4><p>{result.github.description || 'No description provided.'}</p>{result.github.html_url && <a href={result.github.html_url} target="_blank" rel="noopener noreferrer">View on GitHub <ArrowUpRight size={14}/></a>}</div><dl><div><dt>Stars</dt><dd>{result.github.stars?.toLocaleString() ?? '—'}</dd></div><div><dt>Forks</dt><dd>{result.github.forks?.toLocaleString() ?? '—'}</dd></div><div><dt>Open issues</dt><dd>{result.github.open_issues?.toLocaleString() ?? '—'}</dd></div><div><dt>Watchers</dt><dd>{result.github.watchers?.toLocaleString() ?? '—'}</dd></div><div><dt>Default branch</dt><dd>{result.github.default_branch || '—'}</dd></div><div><dt>License</dt><dd>{result.github.license || 'Not listed'}</dd></div><div><dt>Created</dt><dd>{dateLabel(result.github.created_at)}</dd></div><div><dt>Last push</dt><dd>{dateLabel(result.github.pushed_at)}</dd></div></dl>{!!result.github.topics?.length && <div className="ard-github-topics">{result.github.topics.map(topic => <span key={topic}>{topic}</span>)}</div>}</section>}
      <div className="ard-activity-metrics"><div><strong>{result.total_commits.toLocaleString()}</strong><span>Commits on {result.source === 'github_api' ? 'default branch' : 'HEAD'}</span></div><div><strong>{result.total_contributors.toLocaleString()}</strong><span>{result.source === 'github_api' ? 'GitHub contributors' : 'Contributors analyzed'}</span></div><div><strong>{result.active_branches.length.toLocaleString()}</strong><span>{result.source === 'github_api' ? 'Remote branch shown' : 'Local branches'}</span></div><div><strong>{result.sampled_commits.toLocaleString()}</strong><span>Recent commits analyzed</span></div></div>
      <div className="ard-activity-dates"><div><span>Latest commit</span><strong>{dateLabel(result.latest_commit_date)}</strong></div><div><span>{result.sampled_commits === result.total_commits ? 'First commit' : 'Earliest analyzed commit'}</span><strong>{dateLabel(result.first_commit_date)}</strong></div></div>
      {result.source === 'local_git' && result.sampled_commits < result.total_commits && <p className="ard-count">Contributor, activity, and churn totals cover the latest {result.sampled_commits.toLocaleString()} of {result.total_commits.toLocaleString()} commits.</p>}
      {result.source === 'github_api' && <p className="ard-count">Commit timeline shows the latest {result.sampled_commits.toLocaleString()} commits. Contributor rankings come from GitHub{result.contributors_truncated ? ' and are limited to the first 500 contributors' : ''}.</p>}
      <div className="ard-activity-grid"><section className="ard-activity-card"><div className="ard-section-heading"><Users size={16}/><h3>Contributors</h3></div>{result.contributors.length ? result.contributors.map(contributor => <article className="ard-contributor" key={`${contributor.name}:${contributor.email || ''}`}><span className="ard-avatar">{contributor.name.slice(0, 1).toUpperCase()}</span><div><strong>{contributor.name}</strong>{contributor.email && <small>{contributor.email}</small>}{contributor.first_commit_date && contributor.last_commit_date && <small>Active {dateLabel(contributor.first_commit_date)} – {dateLabel(contributor.last_commit_date)}</small>}</div><b>{contributor.commit_count.toLocaleString()} commits</b></article>) : <p className="ard-empty">No contributors recorded.</p>}</section>
      <section className="ard-activity-card"><div className="ard-section-heading"><GitCommitHorizontal size={16}/><h3>Activity & branches</h3></div><div className="ard-branch-list">{result.active_branches.map(branch => <span key={branch}>{branch}</span>)}{!result.active_branches.length && <span>No local branches recorded</span>}</div><h4>Monthly commits in analyzed history</h4><div className="ard-months">{result.monthly_activity.map(({month, commits}) => <div key={month}><span>{month}</span><progress max={Math.max(...result.monthly_activity.map(item => item.commits), 1)} value={commits} aria-label={`${month}: ${commits} commits`}/><strong>{commits}</strong></div>)}{!result.monthly_activity.length && <p>No activity recorded.</p>}</div>{!!result.churn_hotspots.length && <><h4>Frequently changed files</h4><div className="ard-hotspots">{result.churn_hotspots.slice(0, 10).map(file => <div key={file.file_path}><code>{file.file_path}</code><strong>{file.change_count} changes</strong></div>)}</div></>}</section></div>
      <section className="ard-activity-card ard-commits"><div className="ard-section-heading"><GitCommitHorizontal size={16}/><h3>Recent commits</h3><span>Latest {result.recent_commits.length}</span></div>{result.recent_commits.map(commit => { const url = githubCommitUrl(repo.url, commit.commit_sha); return <article className="ard-commit" key={commit.commit_sha}><div className="ard-commit-main"><code>{commit.short_sha}</code><div><strong>{commit.message || '(No commit message)'}</strong><small>{commit.author_name}{commit.author_email ? ` · ${commit.author_email}` : ''}</small></div></div><div className="ard-commit-meta"><time dateTime={commit.date}>{dateLabel(commit.date)}</time>{commit.files_changed != null && <span>{commit.files_changed} files · +{commit.insertions ?? 0} −{commit.deletions ?? 0}</span>}{url && <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`View commit ${commit.short_sha} on GitHub`}><ArrowUpRight size={14}/></a>}</div></article>; })}{!result.recent_commits.length && <p className="ard-empty">No commits found on this branch.</p>}</section>
    </>}
  </div>;
}
