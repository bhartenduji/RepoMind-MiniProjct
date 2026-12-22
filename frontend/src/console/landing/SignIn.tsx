import { API_BASE, fetchJson } from '../services/transport';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import {
  ArrowRight,
  GitBranch,
  Github,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';

export type WorkspaceRole = 'developer' | 'team_lead' | 'admin';
export const workspaceRoleLabels: Record<WorkspaceRole, string> = {
  developer: 'Developer',
  team_lead: 'Team Lead',
  admin: 'Admin',
};

export interface AuthUser {
  email: string;
  provider: string;
  name?: string | null;
  avatar_url?: string | null;
  id?: string;
  role?: WorkspaceRole;
  requested_role?: Exclude<WorkspaceRole, 'developer'> | null;
}

export interface AuthStatus {
  required: boolean;
  origin: string | null;
  providers: {
    google: boolean;
    github: boolean;
    email: boolean;
    email_otp?: boolean;
  };
  user: AuthUser | null;
}

export async function loadAuth(): Promise<AuthStatus> {
  return fetchJson<AuthStatus>('/auth/status');
}

export function submitAuth(path: string, payload?: object) {
  return fetchJson('/auth/' + path, { method: 'POST', body: JSON.stringify(payload ?? {}) });
}

export function oauthUrl(origin: string, provider: 'google' | 'github', action: 'start' | 'callback') {
  const apiPath = new URL(API_BASE, origin).pathname.replace(/\/+$/, '');
  return new URL(`${apiPath}/auth/${provider}/${action}`, origin).href;
}

function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.45c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.47 0-.71-.06-1.4-.18-2.03H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.75 0 5.06-.91 6.75-2.47l-3.3-2.56c-.91.61-2.08.98-3.45.98-2.65 0-4.9-1.79-5.7-4.2l-3.41 2.63C4.56 19.72 8.01 22 12 22z"
      />
      <path
        fill="#FBBC05"
        d="M6.3 13.75A5.97 5.97 0 0 1 6 12c0-.61.11-1.2.3-1.75L2.89 7.62A9.97 9.97 0 0 0 2 12c0 1.61.39 3.13 1.09 4.38l3.21-2.63z"
      />
      <path
        fill="#4285F4"
        d="M12 6.05c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.05 2.99 14.74 2 12 2 8.01 2 4.56 4.28 3.09 7.62l3.21 2.63c.8-2.41 3.05-4.2 5.7-4.2z"
      />
    </svg>
  );
}

export function SignIn({
  status,
  initialError,
  onClose,
  onSuccess,
  onEnterWorkspace,
}: {
  status: AuthStatus | null;
  initialError?: string;
  onClose: () => void;
  onSuccess: (status: AuthStatus) => void;
  onEnterWorkspace: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'login' | 'login/verify' | 'register' | 'register/verify' | 'email/start' | 'email/verify'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [requestedRole, setRequestedRole] = useState<WorkspaceRole>('developer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const passwordMode = mode === 'login' || mode === 'login/verify' || mode === 'register' || mode === 'register/verify';
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'register') {
        await submitAuth('email/start', { email });
        setMode('register/verify');
        return;
      }
      const payload = mode === 'register/verify' ? { email, password, code, requested_role: requestedRole }
        : mode === 'login/verify' ? { email, password, code }
        : passwordMode ? { email, password } : mode === 'email/verify' ? { email, code } : { email };
      const result = await submitAuth(mode === 'register/verify' ? 'register' : mode, payload) as {code_required?: boolean};
      if (mode === 'email/start') {
        setMode('email/verify');
      } else if (mode === 'login' && result.code_required) {
        setCode('');
        setMode('login/verify');
      } else {
        const refreshed = await loadAuth();
        if (!refreshed.user) throw new Error('Session could not be verified. Open the configured workspace address and try again.');
        onSuccess(refreshed);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  function dismiss(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === dialog.current) onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="rm-sign-in"
      aria-labelledby="rm-sign-in-heading"
      onClick={dismiss}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="rm-sign-in-inner">
        <button className="rm-sign-in-close" type="button" aria-label="Close sign-in" onClick={onClose}>
          <X size={20} />
        </button>

        <aside className="rm-sign-in-art" aria-hidden="true">
          <div className="rm-sign-in-brand">
            <GitBranch size={19} />
            <span>RepoMind</span>
          </div>
          <p className="rm-sign-in-tagline">
            Autonomous repository intelligence, architecture graphs, and sandboxed verification.
          </p>

        </aside>

        <div className="rm-sign-in-form">
          <h2 id="rm-sign-in-heading">{status?.user ? 'Your account' : mode.startsWith('register') ? 'Create your account' : 'Welcome back'}</h2>
          {!status?.user && <p className="rm-sign-in-subtitle">{mode.startsWith('register') ? 'Join the workspace with a verified email address.' : 'Sign in securely to continue to your engineering workspace.'}</p>}
          {!status ? <p role="status">Checking sign-in availability…</p> : status.user ? (
            <p>{status.user.email}</p>
          ) : <>
            {(['google', 'github'] as const).map(provider =>
              <button type="button" key={provider} className="rm-oauth-btn" disabled={!status.providers[provider] || busy}
                onClick={() => window.location.assign(oauthUrl(status.origin ?? window.location.origin, provider, 'start'))}>
                {provider === 'google' ? <GoogleMark /> : <Github size={17} />}
                {status.providers[provider]
                  ? `Continue with ${provider === 'google' ? 'Google' : 'GitHub'}`
                  : provider === 'google' ? 'Google unavailable' : 'GitHub setup required'}
              </button>)}
            {!status.providers.github && status.origin && <details className="rm-sign-in-note rm-github-setup">
              <summary>Set up GitHub sign-in</summary>
              <p>Register a GitHub OAuth app with this callback URL.</p>
              <code>{oauthUrl(status.origin, 'github', 'callback')}</code>
              <p>Save its Client ID and Client Secret in <code>backend/.env</code>.</p>
              <a href="https://github.com/settings/developers" target="_blank" rel="noreferrer">Open GitHub developer settings</a>
            </details>}
            {status.providers.email && <form onSubmit={submit}>
              <label>Email<input type="email" autoComplete="email" required value={email} readOnly={mode === 'email/verify' || mode === 'register/verify' || mode === 'login/verify'}
                onChange={event => setEmail(event.target.value)} /></label>
              {passwordMode && <label>Password<div className="rm-pw-wrap">
                <input type={showPassword ? 'text' : 'password'}
                  autoComplete={mode.startsWith('register') ? 'new-password' : 'current-password'} required
                  minLength={mode.startsWith('register') ? 8 : 1} maxLength={128}
                  value={password} onChange={event => setPassword(event.target.value)} />
                <button type="button" className="rm-pw-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(value => !value)}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div></label>}
              {mode.startsWith('register') && <label>Workspace role
                <select value={requestedRole} onChange={event => setRequestedRole(event.target.value as WorkspaceRole)}>
                  {Object.entries(workspaceRoleLabels).filter(([value]) => value !== 'admin').map(([value, label]) =>
                    <option key={value} value={value}>{label}</option>)}
                </select>
                <small>Team Lead and Admin access require approval. Your account starts as Developer.</small>
              </label>}
              {(mode === 'email/verify' || mode === 'register/verify' || mode === 'login/verify') && <label>Code sent to your email<input inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{8}" required value={code} onChange={event => setCode(event.target.value)} /></label>}
              <button className="rm-sign-in-primary" disabled={busy}>{busy ? 'Please wait…' :
                mode === 'register' ? 'Email me a verification code' : mode === 'register/verify' ? 'Verify and create account' : mode === 'login' ? 'Sign in' : mode === 'login/verify' ? 'Verify and sign in' : mode === 'email/start' ? 'Email me a code' : 'Verify code'}</button>
              <div><button type="button" disabled={busy} className="rm-sign-in-secondary"
                onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setPassword(''); setError(''); }}>
                {mode === 'login' ? 'Create an account' : 'Use existing account'}</button>
                {status.providers.email_otp && mode !== 'email/start' && <button type="button" disabled={busy}
                  className="rm-sign-in-secondary" onClick={() => { setMode('email/start'); setCode(''); setError(''); }}>Use email code</button>}
              </div>
            </form>}
            {!Object.values(status.providers).some(Boolean) && <p>Sign-in providers need configuration in this workspace.</p>}
            {status.providers.email && <p className="rm-sign-in-helper">Password sign-in requires an email code on the hosted workspace. Sessions expire after 2 hours.</p>}
          </>}
          {status && (!status.required || status.user) && <button type="button"
            className="rm-sign-in-local" onClick={onEnterWorkspace}>Enter Workspace <ArrowRight size={16} /></button>}
          {(error || initialError) && <p className="rm-sign-in-error" role="alert">{error || initialError}</p>}
        </div>
      </div>
    </dialog>
  );
}
