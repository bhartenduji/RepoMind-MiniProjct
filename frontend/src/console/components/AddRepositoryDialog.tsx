import { useRef, useState, type FormEvent } from 'react';
import { api } from '../services/api';
import type { RepositoryItem } from '../types';
import { ViewportDialog } from './ViewportDialog';

export function AddRepositoryDialog({ initialTarget = '', onClose, onRegistered }: {
  initialTarget?: string;
  onClose: () => void;
  onRegistered: (repository: RepositoryItem, indexingError?: string) => void;
}) {
  const [source, setSource] = useState(initialTarget && !/^(https?:\/\/|git@|ssh:\/\/)/i.test(initialTarget) ? 'local' : 'git_url');
  const [name, setName] = useState(initialTarget.replace(/\.git$/i, '').split(/[\\/]/).filter(Boolean).pop() || '');
  const [target, setTarget] = useState(initialTarget);
  const [branch, setBranch] = useState('main');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  function close() { if (!submitting.current) onClose(); }

  async function register(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !name.trim() || !target.trim()) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const remote = source === 'git_url';
      const repo = await api.repositories.create({
        name: name.trim(), source: remote ? 'git_url' : 'local',
        ...(remote ? { url: target.trim(), branch: branch.trim() || 'main', access_token: token.trim() || undefined } : { path: target.trim() }),
      });
      let indexingError: string | undefined;
      try {
        await api.repositories.index(repo.id);
      } catch (cause) {
        indexingError = cause instanceof Error ? cause.message : 'Indexing could not start.';
      }
      onRegistered(repo, indexingError);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Registration failed.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <ViewportDialog title="Add Repository" onDismiss={close}>
    <form className="rm-register-form" onSubmit={register}>
      <h2>Add Repository</h2>
      <label>Source<select value={source} onChange={e => { setSource(e.target.value); setTarget(''); setToken(''); }}>
        <option value="git_url">Git remote URL</option><option value="local">Local folder</option>
      </select></label>
      <label>Repository name<input required autoFocus value={name} onChange={e => setName(e.target.value)} /></label>
      <label>{source === 'local' ? 'Local folder path' : 'Git repository URL'}<input required value={target}
        placeholder={source === 'local' ? 'C:\\projects\\my-service' : 'https://github.com/owner/repository'}
        onChange={e => setTarget(e.target.value)} /></label>
      {source === 'git_url' && <>
        <label>Branch<input value={branch} onChange={e => setBranch(e.target.value)} /></label>
        <label>Access token (optional)<input type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} /></label>
      </>}
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" className="btn-secondary" disabled={busy} onClick={close}>Cancel</button>
        <button className="btn-primary" disabled={busy || !name.trim() || !target.trim()}>{busy ? 'Registering…' : 'Register and index'}</button></footer>
    </form>
  </ViewportDialog>;
}
