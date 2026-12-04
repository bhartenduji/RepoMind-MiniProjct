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
  Server
} from 'lucide-react';
import { api } from '../services/api';
import { HealthResponse, CapabilitiesResponse, ModelCapability } from '../types';

export const SettingsPage: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, c] = await Promise.allSettled([
        api.health.getHealth(),
        api.health.getCapabilities(),
      ]);
      if (h.status === 'fulfilled') setHealth(h.value);
      if (c.status === 'fulfilled') setCapabilities(c.value);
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
          <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-[#DCFCE7] text-[#15803D] border border-[#BBF7D0]">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D]" />
            <span>AVAILABLE</span>
          </span>
        );
      case 'degraded':
        return (
          <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span>DEGRADED</span>
          </span>
        );
      case 'not_configured':
        return (
          <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-[#F5F7FA] text-[#526477] border border-[#E0E6ED]">
            <span>NOT CONFIGURED</span>
          </span>
        );
      default:
        return (
          <span className="flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>UNAVAILABLE</span>
          </span>
        );
    }
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#008C87] mb-1">
            <span className="w-2 h-2 rounded-full bg-[#008C87]" />
            <span>SYSTEM AUDIT // TELEMETRY & HEALTH</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#102033] flex items-center space-x-2">
            <Settings className="w-7 h-7 text-[#008C87]" />
            <span>Settings &amp; System Health</span>
          </h1>
          <p className="text-sm text-[#526477] mt-1">
            Service connectivity, intelligence model registry, runtime environment configurations, and capability limits.
          </p>
        </div>

        <button
          onClick={loadStatus}
          disabled={loading}
          className="btn-secondary !py-1.5 !px-3.5 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#008C87]' : ''}`} />
          <span>Ping Services</span>
        </button>
      </div>

      {/* Services Health Matrix */}
      <div className="repomind-card p-6 space-y-4">
        <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2">
          <Activity className="w-4 h-4 text-[#008C87]" />
          <span>Live Service Health Matrix</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* SQLite / Postgres DB */}
          <div className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#102033]">Database Engine</span>
              <Database className="w-4 h-4 text-[#8491A3]" />
            </div>
            <div className="pt-1">
              {getServiceBadge(health?.services.database || (health ? 'available' : 'unavailable'))}
            </div>
            <p className="text-[11px] text-[#526477]">
              Async SQLite / PostgreSQL relational storage
            </p>
          </div>

          {/* Neo4j Graph */}
          <div className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#102033]">Neo4j Graph (Optional)</span>
              <Server className="w-4 h-4 text-[#8491A3]" />
            </div>
            <div className="pt-1 flex items-center space-x-1.5">
              {getServiceBadge(health?.services.neo4j || 'not_configured')}
            </div>
            <p className="text-[11px] text-[#526477]">
              Not connected. Built-in in-memory NetworkX engine is active.
            </p>
          </div>

          {/* Docker Sandbox */}
          <div className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#102033]">Docker Sandbox</span>
              <Box className="w-4 h-4 text-[#8491A3]" />
            </div>
            <div className="pt-1">
              {getServiceBadge(health?.services.docker_sandbox || 'not_configured')}
            </div>
            <p className="text-[11px] text-[#526477]">
              Isolated verification container runner
            </p>
          </div>

          {/* LLM Provider */}
          <div className="p-4 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#102033]">Cloud LLM (Optional)</span>
              <Key className="w-4 h-4 text-[#8491A3]" />
            </div>
            <div className="pt-1 flex items-center space-x-1.5">
              {getServiceBadge(capabilities?.services?.llm || 'not_configured')}
            </div>
            <p className="text-[11px] text-[#526477]">
              No API key required. Local neural models &amp; AST parsers active.
            </p>
          </div>
        </div>
      </div>

      {/* Model Capabilities Registry Table */}
      <div className="repomind-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2">
            <Cpu className="w-4 h-4 text-[#008C87]" />
            <span>Model Capabilities &amp; Limitations Registry</span>
          </h3>
          <span className="text-xs text-[#526477] font-mono">
            {capabilities?.models.length || 7} Registered Capabilities
          </span>
        </div>

        <div className="divide-y divide-[#E0E6ED] border border-[#E0E6ED] rounded-2xl overflow-hidden text-xs">
          <div className="p-3 bg-[#FAFCFE] grid grid-cols-12 font-bold text-[#526477] uppercase tracking-wider text-[10px]">
            <div className="col-span-3">Model Name</div>
            <div className="col-span-2">Status</div>
            <div className="col-span-4">Capability Description</div>
            <div className="col-span-3">Documented Limitations</div>
          </div>

          {capabilities?.models.map((model: ModelCapability, idx: number) => (
            <div key={idx} className="p-3.5 grid grid-cols-12 items-center hover:bg-[#F5F7FA] transition">
              <div className="col-span-3 font-mono font-bold text-[#102033]">
                {model.name}
              </div>
              <div className="col-span-2">
                <span className={`px-2.5 py-0.5 rounded-full font-mono uppercase text-[10px] font-semibold border ${
                  model.status === 'available'
                    ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                    : model.status === 'heuristic'
                    ? 'bg-[#E6F5F3] text-[#008C87] border-[#008C87]/20'
                    : 'bg-[#F5F7FA] text-[#526477] border-[#E0E6ED]'
                }`}>
                  {model.status}
                </span>
              </div>
              <div className="col-span-4 text-[#102033] pr-3 leading-relaxed">
                {model.description}
              </div>
              <div className="col-span-3 text-[#526477] text-[11px] leading-relaxed">
                {model.limitations.length > 0 ? (
                  <span className="text-amber-700 font-medium">{model.limitations.join('; ')}</span>
                ) : (
                  <span className="text-[#8491A3]">None documented</span>
                )}
              </div>
            </div>
          )) || (
            <div className="p-6 text-center text-[#8491A3]">Loading capability definitions...</div>
          )}
        </div>
      </div>

      <div className="repomind-card p-6 space-y-4">
        <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2"><Shield className="w-4 h-4 text-[#008C87]" /><span>Runtime Service Configuration</span></h3>
        <p className="text-xs text-[#526477]">Sensitive configuration values are managed by the backend and are not exposed to the browser.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
          {[
            ['Database', health?.services.database], ['FAISS', health?.services.faiss],
            ['Neo4j', health?.services.neo4j], ['Docker sandbox', health?.services.docker_sandbox],
            ['LLM', capabilities?.services.llm],
            ['Backend API', health ? 'available' : loading ? 'checking' : 'unavailable'],
          ].map(([label, status]) => (
            <div key={label} className="p-3.5 bg-[#F5F7FA] border border-[#E0E6ED] rounded-2xl flex items-center justify-between"><span className="text-[#526477]">{label}:</span><span className="text-[#102033] font-semibold">{status || 'Unavailable'}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;
