import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { HealthResponse } from '../types';

export const SystemBanner: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const checkHealth = async () => {
    setLoading(true);
    try {
      const data = await api.health.getHealth();
      setHealth(data);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Cannot reach backend server');
      setHealth(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkHealth();
    const interval = setInterval(checkHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  if (dismissed) return null;

  if (error) {
    return (
      <div role="alert" className="rm-system-banner rm-offline bg-rose-50 dark:bg-workspace-surface border-b border-rose-200 dark:border-workspace-line text-rose-800 dark:text-workspace-error px-4 py-2.5 text-xs sm:text-sm flex items-center justify-between transition-colors">
        <div className="flex items-center space-x-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-workspace-error shrink-0" />
          <span>
            <strong>Backend Offline</strong><span className="banner-detail">Cannot connect to the RepoMind API. Repository data is unavailable.</span>
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={checkHealth}
            disabled={loading}
            className="flex items-center space-x-1 px-2.5 py-1 text-xs font-medium bg-rose-600 text-white hover:bg-rose-700 dark:bg-workspace-raised dark:hover:bg-workspace-raised rounded-lg transition"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Retry</span>
          </button>
          <button
            aria-label="Dismiss status banner" onClick={() => setDismissed(true)}
            className="text-xs text-rose-600 dark:text-workspace-error hover:text-rose-800 dark:hover:text-workspace-error px-1.5"
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  if (health && health.status === 'degraded') {
    const degradedServices = Object.entries(health.services)
      .filter(([_, status]) => status === 'unavailable' || status === 'degraded')
      .map(([name, status]) => `${name}: ${status}`);

    if (degradedServices.length === 0) return null;

    return (
      <div role="status" className="rm-system-banner bg-amber-50 dark:bg-workspace-surface border-b border-amber-200 dark:border-workspace-line text-amber-800 dark:text-workspace-warning px-4 py-2 text-xs sm:text-sm flex items-center justify-between transition-colors">
        <div className="flex items-center space-x-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-workspace-warning shrink-0" />
          <span>
            <strong>Degraded Mode:</strong> Services running with reduced capability ({degradedServices.join(', ')}).
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={checkHealth}
            className="flex items-center space-x-1 px-2 py-0.5 text-xs font-medium bg-amber-600 text-white hover:bg-amber-700 dark:bg-workspace-raised dark:hover:bg-workspace-raised rounded-lg transition"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Check</span>
          </button>
          <button
            aria-label="Dismiss status banner" onClick={() => setDismissed(true)}
            className="text-xs text-amber-600 dark:text-workspace-warning hover:text-amber-800 dark:hover:text-workspace-warning px-1.5"
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  return null;
};

export default SystemBanner;
