import React, { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
export interface WorkspaceSource { files: string[]; file: string; content: string; diff: string; is_git: boolean; message: string }
export function RepositorySource({ repositoryId, kind = 'diff', onLoad, pythonOnly = false, disabled = false }: {
  repositoryId?: string;
  kind?: 'source' | 'diff';
  onLoad: (data: WorkspaceSource) => void;
  pythonOnly?: boolean;
  disabled?: boolean;
}) {
  const [file, setFile] = useState('');
  const [mode, setMode] = useState('working');
  const [revision, refresh] = useState(0);
  const [files, setFiles] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const callback = useRef(onLoad); callback.current = onLoad;
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    callback.current({ files: [], file: '', content: '', diff: '', is_git: false, message: '' });
    if (!repositoryId) { setFiles([]); setMessage('Select a repository to load actual source and changes.'); return; }
    setLoading(true); setMessage('');
    api.repositories.workspace(repositoryId, file, mode, kind, controller.signal).then(data => {
      if (cancelled) return;
      setFiles(pythonOnly ? data.files.filter(path => /\.py$/i.test(path)) : data.files);
      if (pythonOnly && !/\.py$/i.test(data.file)) {
        const firstPython = data.files.find(path => /\.py$/i.test(path));
        if (firstPython && file !== firstPython) { setFile(firstPython); return; }
        setMessage('No Python source files are available in this checkout.');
        return;
      }
      callback.current(data);
      if (kind === 'source') {
        setMessage(data.file ? `Loaded ${data.file} from disk.` : 'No source files are available.');
      } else {
        setMessage(data.message || (data.diff ? `Loaded ${data.file || 'all repository changes'}.` : 'No changes in this selection.'));
      }
    }).catch(e => { if (!cancelled) setMessage(e.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; controller.abort(); };
  }, [repositoryId, file, mode, kind, revision, pythonOnly]);
  return <div className="vercel-card p-4 space-y-3">
    <div className="flex flex-wrap gap-3 items-center">
      <label>Repository file <select aria-label="Repository file" value={file} onChange={e => setFile(e.target.value)} disabled={!repositoryId || loading || disabled} className="bg-transparent border rounded-lg p-2 max-w-full">
        <option value="">{kind === 'diff' ? 'All changed files' : pythonOnly ? 'First Python file' : 'Default source file'}</option>
        {files.map(path => <option key={path} value={path}>{path}</option>)}
      </select></label>
      {kind === 'diff' && <select aria-label="Git change source" value={mode} disabled={loading || disabled} onChange={e => setMode(e.target.value)} className="bg-transparent border rounded-lg p-2"><option value="working">Unstaged + untracked</option><option value="staged">Staged changes</option></select>}
      <button className="btn-secondary" disabled={loading || !repositoryId || disabled} onClick={() => refresh(v => v + 1)}>Refresh from disk</button>
    </div>
    <p role="status" className="text-sm rm-muted">{loading ? 'Loading repository source...' : message}</p>
  </div>;
}
