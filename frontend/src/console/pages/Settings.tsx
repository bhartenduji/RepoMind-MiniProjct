import React, { useEffect, useState } from 'react';
import {
  Settings,
  Activity,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Cpu,
  Database,
  Box,
  Key,
  Shield,
  Server,
  UserCheck
} from 'lucide-react';
import { api } from '../services/api';
import { HealthResponse, CapabilitiesResponse, ModelCapability } from '../types';
import { loadAuth, oauthUrl, type AuthStatus } from '../landing/SignIn';

export const SettingsPage: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, c, a] = await Promise.allSettled([
        api.health.getHealth(),
        api.health.getCapabilities(),
        loadAuth(),
      ]);
      if (h.status === 'fulfilled') setHealth(h.value);
      if (c.status === 'fulfilled') setCapabilities(c.value);
      if (a.status === 'fulfilled') setAuthStatus(a.value);
      if (h.status === 'rejected' || c.status === 'rejected') {
        setError('Some status checks could not be loaded. Refresh to try again.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch settings & health');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const getServiceBadge = (status?: string) => {
    switch (status) {
      case 'available':
        return (
          <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-emerald-50 text-emerald-700 dark:bg-workspace-surface dark:text-workspace-success border border-emerald-200 dark:border-workspace-line">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>AVAILABLE</span>
          </span>
        );
      case 'degraded':
        return (
          <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border border-amber-200 dark:border-workspace-line">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span>DEGRADED</span>
          </span>
        );
      case 'not_configured':
        return (
          <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-slate-100 text-slate-700 dark:bg-workspace-raised dark:text-workspace-secondary border border-slate-200 dark:border-workspace-line">
            <span>NOT CONFIGURED</span>
          </span>
        );
      default:
        return (
          <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-rose-50 text-rose-700 dark:bg-workspace-surface dark:text-workspace-error border border-rose-200 dark:border-workspace-line">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>UNAVAILABLE</span>
          </span>
        );
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-workspace-line">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
            <Settings className="w-6 h-6 text-slate-800 dark:text-workspace-ink" />
            <span>Settings & System Health</span>
          </h1>
          <p className="text-sm rm-muted dark:text-workspace-secondary mt-1">
            Service connectivity, intelligence model registry, runtime environment configurations, and capability limits.
          </p>
        </div>

        <button
          onClick={loadStatus}
          disabled={loading}
          className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Ping Services</span>
        </button>
      </div>

      {/* Services Health Matrix */}
      <div className="vercel-card p-6 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
          <Activity className="w-4 h-4 text-emerald-600 dark:text-workspace-success" />
          <span>Live Service Health Matrix</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* SQLite / Postgres DB */}
          <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-workspace-ink">Database Engine</span>
              <Database className="w-4 h-4 text-slate-600 dark:text-workspace-secondary" />
            </div>
            <div className="pt-1">
              {getServiceBadge(health?.services.database || (health ? 'available' : 'unavailable'))}
            </div>
            <p className="text-[11px] rm-muted dark:text-workspace-secondary">
              Async SQLite / PostgreSQL relational storage
            </p>
          </div>

          {/* Neo4j Graph */}
          <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-workspace-ink">Neo4j Graph (Optional)</span>
              <Server className="w-4 h-4 text-slate-600 dark:text-workspace-secondary" />
            </div>
            <div className="pt-1 flex items-center space-x-1.5">
              {getServiceBadge(health?.services.neo4j || 'not_configured')}
            </div>
            <p className="text-[11px] rm-muted dark:text-workspace-secondary">
              {health?.services.neo4j === 'available'
                ? 'Connected. RepoMind is using Neo4j for repository graphs.'
                : health?.services.neo4j === 'unavailable'
                  ? 'Configured, but RepoMind cannot use Neo4j right now.'
                  : health
                    ? 'Using the built-in NetworkX graph engine.'
                    : 'Checking graph database status…'}
            </p>
          </div>

          {/* Docker Sandbox */}
          <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-workspace-ink">Docker Sandbox</span>
              <Box className="w-4 h-4 text-slate-600 dark:text-workspace-secondary" />
            </div>
            <div className="pt-1">
              {health ? getServiceBadge(health.services.docker_sandbox) : <span className="text-xs rm-muted">{loading ? 'Checking…' : 'Status unavailable'}</span>}
            </div>
            <p className="text-[11px] rm-muted dark:text-workspace-secondary">
              {health?.services.docker_sandbox === 'available'
                ? 'Docker Engine is reachable. Verification runs in an isolated container.'
                : health?.services.docker_sandbox === 'unavailable'
                  ? 'Sandbox is enabled, but the backend could not reach Docker Engine.'
                  : health?.services.docker_sandbox === 'not_configured'
                    ? 'Sandbox is disabled in the backend configuration.'
                    : 'Isolated verification container runner'}
            </p>
          </div>

          {/* LLM Provider */}
          <div className="p-4 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-workspace-ink">Cloud LLM (Optional)</span>
              <Key className="w-4 h-4 text-slate-600 dark:text-workspace-secondary" />
            </div>
            <div className="pt-1 flex items-center space-x-1.5">
              {capabilities?.llm_configuration
                ? <span className="text-[11px] font-mono rm-muted">CONFIGURED</span>
                : getServiceBadge(capabilities?.services?.llm || 'not_configured')}
            </div>
            <p className="text-[11px] rm-muted dark:text-workspace-secondary">
              {capabilities?.llm_configuration
                ? `${capabilities.llm_configuration.provider === 'gemini' ? 'Gemini' : 'OpenAI'} · ${capabilities.llm_configuration.model}. Used when selected for a run.`
                : 'Configure Gemini or OpenAI on the backend to enable optional assistance.'}
            </p>
          </div>
        </div>
      </div>

      {/* Model Capabilities Registry Table */}
      <div className="vercel-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
            <Cpu className="w-4 h-4 text-slate-700 dark:text-workspace-secondary" />
            <span>Model Capabilities & Limitations Registry</span>
          </h3>
          <span className="text-xs rm-muted font-mono">
            {capabilities && `${capabilities.models.filter(model => model.availability === 'available').length} of ${capabilities.models.length} available`}
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-workspace-line border border-slate-200 dark:border-workspace-line rounded-2xl overflow-hidden text-xs">
          <div className="p-3 bg-slate-50 dark:bg-workspace-raised grid grid-cols-12 font-bold rm-muted uppercase tracking-wider text-[10px]">
            <div className="col-span-3">Capability and type</div>
            <div className="col-span-2">Readiness & method</div>
            <div className="col-span-4">Capability Description</div>
            <div className="col-span-3">Documented Limitations</div>
          </div>

          {capabilities?.models.map((model: ModelCapability) => (
            <div key={model.name} className="p-3.5 grid grid-cols-12 items-center hover:bg-slate-50 dark:hover:bg-workspace-raised transition">
              <div className="col-span-3 font-mono font-bold text-slate-900 dark:text-workspace-ink">
                {model.name}
                <p className="font-sans font-normal rm-muted mt-1">{(model.engine_type || 'analysis_engine').replace(/_/g, ' ')}</p>
                <p className="font-sans font-normal rm-muted mt-1">Version: {model.version || 'Unversioned'}</p>
              </div>
              <div className="col-span-2 space-y-1 pr-2" title={model.readiness_detail}>
                <div className="inline-flex">{getServiceBadge(model.availability)}</div>
                {model.method && <p className="rm-muted">{model.method}</p>}
                {model.availability !== 'available' && <p className="rm-muted">{model.readiness_detail}</p>}
              </div>
              <div className="col-span-4 text-slate-700 dark:text-workspace-secondary pr-3 leading-relaxed">
                {model.description}
                <p className="rm-muted mt-2">Languages: {model.supported_languages?.join(', ') || 'Not specified'}</p>
                <p className="rm-muted">Inputs: {model.data_requirements?.join('; ') || 'Not specified'}</p>
                <p className="rm-muted">Last execution (this server run): {model.last_execution ? new Date(model.last_execution).toLocaleString() : 'Not recorded'}</p>
                <p className="rm-muted">Evaluation: {model.evaluation_metrics && Object.keys(model.evaluation_metrics).length ? Object.entries(model.evaluation_metrics).map(([name, value]) => `${name} ${value}`).join(', ') : 'No installed evaluation artifact'}</p>
              </div>
              <div className="col-span-3 rm-muted text-[11px] leading-relaxed">
                {model.limitations.length > 0 ? (
                  <span className="text-amber-700 dark:text-workspace-warning font-medium">{model.limitations.join('; ')}</span>
                ) : (
                  <span className="rm-muted">None documented</span>
                )}
              </div>
            </div>
          )) || (
            <div className="p-6 text-center rm-muted">{loading ? 'Checking local capabilities…' : 'Capability status unavailable'}</div>
          )}
        </div>
      </div>

      {/* Authentication & Workspace Access */}
      <div className="vercel-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
              <UserCheck className="w-4 h-4 text-emerald-600 dark:text-workspace-accent" />
              <span>Authentication &amp; Workspace Access</span>
            </h3>
            <p className="text-xs rm-muted mt-1">
              Check the sign-in methods configured for this workspace.
            </p>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <span className="px-3 py-1 rounded-full text-[11px] font-mono rm-panel border border-[var(--line)] rm-ink">
              Mode: {authStatus?.required ? 'PROTECTED' : 'OPEN (LOCAL)'}
            </span>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('rm-open-signin'))}
              className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold"
            >
              Open Sign-In
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {[
            {
              title: 'Continue with Google',
              desc: 'OAuth2 PKCE login for personal and Google Workspace developer accounts.',
              configured: authStatus?.providers.google,
            },
            {
              title: 'Continue with GitHub',
              desc: 'Sign in with a verified email on your GitHub account.',
              configured: authStatus?.providers.github,
              callback: authStatus?.origin ? oauthUrl(authStatus.origin, 'github', 'callback') : undefined,
            },
            {
              title: 'Personal or work email OTP',
              desc: 'Passwordless one-time verification code delivery for team seats.',
              configured: authStatus?.providers.email_otp,
            },
          ].map((item) => (
            <div
              key={item.title}
              className="p-4 rounded-2xl rm-panel border border-[var(--line)] flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold rm-ink">{item.title}</span>
                {getServiceBadge(authStatus ? item.configured ? 'available' : 'not_configured' : undefined)}
              </div>
              <p className="rm-muted leading-relaxed">{item.desc}</p>
              {item.callback && <p className="rm-muted">Callback URL <code className="break-all">{item.callback}</code></p>}
            </div>
          ))}
        </div>
      </div>

      {/* Masked Environment Configuration Status */}
      <div className="vercel-card p-6 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
          <Shield className="w-4 h-4 text-slate-700 dark:text-workspace-secondary" />
          <span>Environment & Configuration Parameters (Masked)</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
          <div className="p-3.5 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl flex items-center justify-between">
            <span className="rm-muted">FASTAPI_PORT:</span>
            <span className="text-slate-900 dark:text-workspace-ink font-bold">8000</span>
          </div>

          <div className="p-3.5 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl flex items-center justify-between">
            <span className="rm-muted">DATABASE_URL:</span>
            <span className="text-emerald-700 dark:text-workspace-success font-semibold truncate max-w-[200px]">sqlite+aiosqlite:///./repomind.db</span>
          </div>

          <div className="p-3.5 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl flex items-center justify-between">
            <span className="rm-muted">EMBEDDING_MODEL:</span>
            <span className="text-slate-900 dark:text-workspace-ink font-semibold">
              {capabilities?.models.find(model => model.name === 'embedding_retrieval')?.method ?? 'Unknown'}
            </span>
          </div>

          <div className="p-3.5 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl flex items-center justify-between">
            <span className="rm-muted">LLM_API_KEY:</span>
            <span className="rm-muted">&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;</span>
          </div>

          <div className="p-3.5 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl flex items-center justify-between">
            <span className="rm-muted">DOCKER_SANDBOX_TIMEOUT:</span>
            <span className="text-slate-900 dark:text-workspace-ink font-semibold">60s (Memory: 512m)</span>
          </div>

          <div className="p-3.5 bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-2xl flex items-center justify-between">
            <span className="rm-muted">WORKFLOW_SAFETY_MAX_STEPS:</span>
            <span className="text-slate-900 dark:text-workspace-ink font-semibold">50 steps bounded</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;
