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
    const interval = setInterval(checkHealth, 45000);
    return () => clearInterval(interval);
  }, []);

  if (dismissed) return null;

  if (error) {
    return (
      <div className="bg-[#FEF2F2] border-b border-[#FECACA] text-[#991B1B] px-4 py-2 text-xs flex items-center justify-between font-sans">
        <div className="flex items-center space-x-2">
          <XCircle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
          <span>
            <strong>Backend offline.</strong> Repository intelligence is unavailable. Retry when the API is running.
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={checkHealth}
            disabled={loading}
            className="flex items-center space-x-1 px-2 py-0.5 text-xs font-semibold bg-white border border-[#FECACA] hover:bg-[#FEE2E2] rounded transition text-[#991B1B]"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Retry</span>
          </button>
          <button
            onClick={() => setDismissed(true)}
            className="text-xs text-[#DC2626] hover:text-[#991B1B] px-1"
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  if (health && health.status === 'degraded') {
    return (
      <div className="bg-[#FFFBEB] border-b border-[#FDE68A] text-[#92400E] px-4 py-2 text-xs flex items-center justify-between font-sans">
        <div className="flex items-center space-x-2">
          <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
          <span>
            <strong>Degraded Capability:</strong> Sandbox active with reduced AST telemetry.
          </span>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={checkHealth}
            className="flex items-center space-x-1 px-2 py-0.5 text-xs font-semibold bg-white border border-[#FDE68A] hover:bg-[#FEF3C7] rounded transition text-[#92400E]"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Check</span>
          </button>
          <button
            onClick={() => setDismissed(true)}
            className="text-xs text-[#D97706] hover:text-[#92400E] px-1"
          >
            ✕
          </button>
        </div>
      </div>
    );
  }

  return null;
};
