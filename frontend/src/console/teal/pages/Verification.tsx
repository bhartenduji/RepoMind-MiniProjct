import React, { useState, useEffect } from 'react';
import {
  FlaskConical,
  Play,
  RefreshCw,
  Terminal,
  FileCode,
  Copy,
  Check,
  Box,
  AlertOctagon
} from 'lucide-react';
import { api } from '../services/api';
import { TestGenerationResponse, VerificationResult } from '../types';

interface VerificationProps {
  selectedRepoId?: string;
}

export const Verification: React.FC<VerificationProps> = ({ selectedRepoId: propRepoId }) => {
  const [selectedRepoId, setSelectedRepoId] = useState<string>(() => {
    return propRepoId || localStorage.getItem('repomind_active_repo') || '';
  });
  const [targetFile, setTargetFile] = useState('backend/app/knowledge/retriever.py');
  const [targetFunction, setTargetFunction] = useState('KnowledgeRetriever.search');
  const [generating, setGenerating] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [startingDocker, setStartingDocker] = useState(false);
  const [generatedTest, setGeneratedTest] = useState<TestGenerationResponse | null>(null);
  const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);
  const [dockerAvailable, setDockerAvailable] = useState<boolean | null>(null);
  const [sandboxInfo, setSandboxInfo] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const checkDocker = async () => {
      try {
        const s = await api.verification.getSandboxStatus();
        setDockerAvailable(s.daemon_running);
        setSandboxInfo(s);
      } catch {
        setDockerAvailable(false);
      }
    };
    checkDocker();
  }, []);

  const handleStartDocker = async () => {
    setStartingDocker(true);
    setError(null);
    try {
      await api.verification.startDockerDaemon();
      let attempts = 0;
      const poll = setInterval(async () => {
        attempts++;
        try {
          const s = await api.verification.getSandboxStatus();
          if (s.daemon_running) {
            setDockerAvailable(true);
            setSandboxInfo(s);
            setStartingDocker(false);
            clearInterval(poll);
          }
        } catch {}
        if (attempts >= 15) {
          setStartingDocker(false);
          clearInterval(poll);
        }
      }, 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to start Docker Desktop');
      setStartingDocker(false);
    }
  };

  const handleGenerateTest = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await api.reviews.generateTest(targetFile, undefined, selectedRepoId);
      setGeneratedTest(res);
      setVerificationResult(null);
    } catch (err: any) {
      setError(err.message || 'Test generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleRunVerification = async () => {
    if (!generatedTest) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await api.reviews.runVerification(
        generatedTest.primary_test_path,
        generatedTest.primary_test_code,
        selectedRepoId
      );
      setVerificationResult(res);
    } catch (err: any) {
      setError(err.message || 'Verification execution failed');
    } finally {
      setVerifying(false);
    }
  };

  const handleCopyCode = () => {
    if (!generatedTest) return;
    navigator.clipboard.writeText(generatedTest.primary_test_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto bg-transparent relative">
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E0E6ED]">
        <div>
          <div className="inline-flex items-center space-x-2 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#008C87] mb-1">
            <span className="w-2 h-2 rounded-full bg-[#008C87]" />
            <span>SANDBOX VERIFIER // DOCKER RUNTIME</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#102033] flex items-center space-x-2.5">
            <FlaskConical className="w-7 h-7 text-[#008C87]" />
            <span>Test Generation &amp; Sandbox Verification</span>
          </h1>
          <p className="text-sm text-[#526477] mt-1">
            Synthesize pytest unit test suites and verify execution inside an isolated ephemeral Docker container sandbox.
          </p>
        </div>

        {/* Docker Sandbox Status Badge */}
        <div className="flex items-center space-x-2 bg-white px-3.5 py-1.5 rounded-full border border-[#E0E6ED] shadow-xs">
          <Box className="w-4 h-4 text-[#8491A3]" />
          <span className="text-xs text-[#526477] font-medium">Sandbox:</span>
          {dockerAvailable === null ? (
            <span className="text-xs font-mono text-[#8491A3]">Checking...</span>
          ) : dockerAvailable ? (
            <span className="text-xs font-mono font-semibold text-[#15803D] flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-[#15803D] animate-pulse"></span>
              <span>DOCKER ACTIVE</span>
            </span>
          ) : (
            <div className="flex items-center space-x-2">
              <span className="text-xs font-mono font-semibold text-rose-600 flex items-center space-x-1">
                <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                <span>DAEMON STOPPED</span>
              </span>
              <button
                onClick={handleStartDocker}
                disabled={startingDocker}
                className="btn-teal !py-0.5 !px-2.5 text-[11px] flex items-center space-x-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${startingDocker ? 'animate-spin' : ''}`} />
                <span>{startingDocker ? 'Starting...' : 'Start Docker'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Target Component Selector */}
      <div className="repomind-card p-6 space-y-4">
        <h3 className="text-sm font-bold text-[#102033]">Target Component Selection</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#526477] mb-1.5 uppercase">Target File</label>
            <input
              type="text"
              value={targetFile}
              onChange={(e) => setTargetFile(e.target.value)}
              className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl px-3.5 py-2 text-xs font-mono text-[#102033] focus:outline-none focus:border-[#008C87]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#526477] mb-1.5 uppercase">Target Symbol / Function</label>
            <input
              type="text"
              value={targetFunction}
              onChange={(e) => setTargetFunction(e.target.value)}
              className="w-full bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl px-3.5 py-2 text-xs font-mono text-[#102033] focus:outline-none focus:border-[#008C87]"
            />
          </div>
        </div>

        <button
          onClick={handleGenerateTest}
          disabled={generating}
          className="btn-teal flex items-center space-x-2 cursor-pointer disabled:opacity-50"
        >
          {generating ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Analyzing AST &amp; Synthesizing Assertions...</span>
            </>
          ) : (
            <>
              <FileCode className="w-3.5 h-3.5" />
              <span>Generate Test Suite</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs">
          {error}
        </div>
      )}

      {/* Split View: Generated Test Preview + Sandbox Terminal */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left: Code Preview */}
        <div className="repomind-card p-6 flex flex-col space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <span className="text-xs font-bold text-[#102033] uppercase tracking-wider flex items-center space-x-2">
              <FileCode className="w-4 h-4 text-[#008C87]" />
              <span>Generated Unit Test Suite</span>
            </span>
            {generatedTest && (
              <button
                onClick={handleCopyCode}
                className="flex items-center space-x-1 text-xs text-[#526477] hover:text-[#102033] transition font-medium cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Test'}</span>
              </button>
            )}
          </div>

          {!generatedTest ? (
            <div className="py-24 text-center text-[#8491A3] text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6F5F3] text-[#008C87] flex items-center justify-center">
                <FlaskConical className="w-6 h-6" />
              </div>
              <p className="max-w-xs text-[#526477]">
                Click &quot;Generate Test Suite&quot; above to produce regression assertions.
              </p>
            </div>
          ) : (
            <div className="space-y-3 flex-1 flex flex-col">
              <div className="text-xs font-mono text-[#008C87] font-semibold">
                {generatedTest.primary_test_path}
              </div>
              <pre className="p-4 bg-[#0C2233] border border-[#0C2233] rounded-2xl font-mono text-xs text-emerald-300 overflow-x-auto whitespace-pre-wrap leading-relaxed flex-1">
                {generatedTest.primary_test_code}
              </pre>

              <button
                onClick={handleRunVerification}
                disabled={verifying}
                className="btn-teal w-full flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                {verifying ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Executing in Docker Sandbox Container...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>Run Verification in Sandbox</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Right: Sandbox Terminal & Status */}
        <div className="repomind-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E0E6ED]">
            <h3 className="text-sm font-bold text-[#102033] flex items-center space-x-2">
              <Terminal className="w-4 h-4 text-[#008C87]" />
              <span>Sandbox Execution Console</span>
            </h3>
            {verificationResult && (
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold uppercase border ${
                verificationResult.status === 'PASSED'
                  ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                  : verificationResult.status === 'BLOCKED'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}>
                {verificationResult.status}
              </span>
            )}
          </div>

          {!verificationResult ? (
            <div className="py-24 text-center text-[#8491A3] text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6F5F3] text-[#008C87] flex items-center justify-center">
                <Terminal className="w-6 h-6" />
              </div>
              <p className="max-w-xs text-[#526477]">
                Run verification to execute tests in an isolated Docker container sandbox.
              </p>
            </div>
          ) : (
            <div className="space-y-3 flex-1 flex flex-col text-xs font-mono">
              {/* Telemetry Row */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl">
                  <span className="text-[10px] text-[#526477] uppercase font-bold">Exit Code</span>
                  <div className={`font-bold text-base mt-0.5 ${verificationResult.exit_code === 0 ? 'text-[#15803D]' : 'text-rose-600'}`}>
                    {verificationResult.exit_code ?? 'Unavailable'}
                  </div>
                </div>
                <div className="p-3 bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl">
                  <span className="text-[10px] text-[#526477] uppercase font-bold">Duration</span>
                  <div className="text-[#102033] font-bold text-base mt-0.5">
                    {verificationResult.duration_seconds}s
                  </div>
                </div>
                <div className="p-3 bg-[#F5F7FA] border border-[#E0E6ED] rounded-xl">
                  <span className="text-[10px] text-[#526477] uppercase font-bold">Sandbox Mode</span>
                  <div className="text-[#008C87] font-bold text-base mt-0.5">
                    {verificationResult.docker_active ? 'Ephemeral Docker' : 'Blocked'}
                  </div>
                </div>
              </div>

              {/* Terminal Log Output */}
              <div className="p-4 bg-[#0C2233] border border-[#0C2233] rounded-xl text-slate-100 flex-1 overflow-auto whitespace-pre-wrap leading-relaxed max-h-72">
                {verificationResult.output}
              </div>

              {verificationResult.status === 'BLOCKED' && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs space-y-3">
                  <div className="flex items-center space-x-2 font-bold">
                    <AlertOctagon className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>Docker Container Sandbox Unavailable (Reported as BLOCKED)</span>
                  </div>
                  <p className="text-xs text-[#526477] leading-relaxed font-sans">
                    RepoMind enforces zero simulated executions. To prevent unisolated host contamination, tests must execute inside disposable Docker containers with memory quotas (<span className="text-[#102033] font-mono font-semibold">512MB</span>) and CPU limits (<span className="text-[#102033] font-mono font-semibold">1.0</span>).
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      onClick={handleStartDocker}
                      disabled={startingDocker}
                      className="btn-teal cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${startingDocker ? 'animate-spin' : ''}`} />
                      <span>{startingDocker ? 'Starting Docker Desktop Engine...' : 'Launch Docker Desktop Sandbox'}</span>
                    </button>
                    <span className="text-xs text-[#526477] font-sans">
                      Or start Docker Desktop manually from the Windows Start menu.
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Verification;
