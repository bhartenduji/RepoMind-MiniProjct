import { RepositorySource } from '../components/RepositorySource';
import React, { useState, useEffect } from 'react';
import {
  FlaskConical,
  Play,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Terminal,
  FileCode,
  Copy,
  Check,
  Box,
  Cpu,
  ShieldCheck,
  AlertOctagon
} from 'lucide-react';
import { api } from '../services/api';
import { TestGenerationResponse, VerificationResult } from '../types';

interface VerificationProps {
  selectedRepoId?: string;
}

export const Verification: React.FC<VerificationProps> = ({ selectedRepoId: propRepoId }) => {
  const selectedRepoId = propRepoId || '';
  const [targetFile, setTargetFile] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [targetFunction, setTargetFunction] = useState('');
  const [behaviorCases, setBehaviorCases] = useState('[]');
  const [generating, setGenerating] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [startingDocker, setStartingDocker] = useState(false);
  const [generatedTest, setGeneratedTest] = useState<TestGenerationResponse | null>(null);
  const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);
  const [sandboxInfo, setSandboxInfo] = useState<Awaited<ReturnType<typeof api.verification.getSandboxStatus>> | null>();
  const dockerAvailable = sandboxInfo?.sandbox_enabled && sandboxInfo.daemon_running;
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const checkDocker = async () => {
      try {
        const s = await api.verification.getSandboxStatus();
        setSandboxInfo(s);
      } catch {
        setSandboxInfo(null);
      }
    };
    checkDocker();
  }, []);

  const handleStartDocker = async () => {
    setStartingDocker(true);
    setError(null);
    try {
      await api.verification.startDockerDaemon();
      for (let attempt = 0; attempt < 15; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        try {
          const s = await api.verification.getSandboxStatus();
          setSandboxInfo(s);
          if (s.daemon_running || !s.sandbox_enabled) break;
        } catch {
          setSandboxInfo(null);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Failed to start Docker Desktop');
    } finally {
      setStartingDocker(false);
    }
  };

  const handleGenerateTest = async () => {
    if (!targetFile || !sourceText.trim()) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await api.reviews.generateTest(targetFile, undefined, selectedRepoId || undefined, targetFunction || undefined, JSON.parse(behaviorCases));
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
      if(res.status==='PASSED')window.dispatchEvent(new Event('rm-success'));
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
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      <RepositorySource repositoryId={selectedRepoId} kind="source" pythonOnly disabled={generating || verifying}
        onLoad={data => {
          setTargetFile(data.file);
          setSourceText(data.content);
          setTargetFunction('');
          setBehaviorCases('[]');
          setGeneratedTest(null);
          setVerificationResult(null);
          setError(null);
        }} />
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-workspace-line">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
            <FlaskConical className="w-6 h-6 text-slate-800 dark:text-workspace-ink" />
            <span>Test Generation & Sandbox Verification</span>
          </h1>
          <p className="text-sm rm-muted dark:text-workspace-secondary mt-1">
            Generate Python syntax and symbol checks with behavioral test templates and verify execution inside an isolated ephemeral Docker container sandbox.
          </p>
        </div>

        {/* Docker Sandbox Status Badge */}
        <div className="flex items-center space-x-2 bg-white dark:bg-workspace-raised px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-workspace-line shadow-xs">
          <Box className="w-4 h-4 rm-muted" />
          <span className="text-xs rm-muted font-medium">Sandbox:</span>
          {sandboxInfo === undefined ? (
            <span className="text-xs font-mono rm-muted">Checking...</span>
          ) : dockerAvailable ? (
            <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-workspace-success flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>DOCKER ACTIVE</span>
            </span>
          ) : (
            <div className="flex items-center space-x-2">
              <span title={sandboxInfo?.message || 'Could not read sandbox status.'} className="text-xs font-mono font-semibold text-rose-600 dark:text-workspace-error flex items-center space-x-1">
                <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                <span>{sandboxInfo?.sandbox_enabled === false ? 'DISABLED' : 'UNAVAILABLE'}</span>
              </span>
              {sandboxInfo?.sandbox_enabled && sandboxInfo.desktop_exe_found && !sandboxInfo.daemon_running && <button
                onClick={handleStartDocker}
                disabled={startingDocker}
                className="px-2.5 py-0.5 rounded-full bg-slate-900 hover:bg-black text-white font-semibold text-[11px] flex items-center space-x-1 transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${startingDocker ? 'animate-spin' : ''}`} />
                <span>{startingDocker ? 'Starting...' : 'Start Docker'}</span>
              </button>}
            </div>
          )}
        </div>
      </div>

      {/* Target Component Selector */}
      <div className="vercel-card p-6 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink">Target Component Selection</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="verification-target" className="block text-xs font-semibold text-slate-700 dark:text-workspace-secondary mb-1.5">Target file</label>
            <input
              id="verification-target"
              type="text"
              value={targetFile}
              readOnly
              placeholder="Choose a Python file above"
              className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-workspace-ink focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
          <div>
            <label htmlFor="verification-symbol" className="block text-xs font-semibold text-slate-700 dark:text-workspace-secondary mb-1.5">Target function (optional)</label>
            <input
              id="verification-symbol"
              type="text"
              value={targetFunction}
              placeholder="All functions in the file"
              onChange={(e) => setTargetFunction(e.target.value)}
              className="w-full bg-slate-50 dark:bg-workspace-raised border border-slate-200 dark:border-workspace-line rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-workspace-ink focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
        </div>
        {targetFile && <details open className="rounded-xl border border-slate-200 dark:border-workspace-line">
          <summary className="cursor-pointer px-4 py-2 text-sm font-medium">Source loaded from disk</summary>
          <pre tabIndex={0} aria-label="Selected Python file source" className="max-h-72 overflow-auto bg-slate-50 dark:bg-workspace-raised p-4 text-xs leading-relaxed"><code>{sourceText || '(Empty file)'}</code></pre>
        </details>}

        <label className="block text-sm">Optional behavioral contracts (JSON array)
          <textarea aria-label="Behavioral contracts" className="w-full p-3 border rounded-xl bg-transparent font-mono text-xs" rows={5} value={behaviorCases} onChange={e => setBehaviorCases(e.target.value)} />
        </label>
        <p className="text-xs rm-muted">Example: {JSON.stringify([{function: 'add', args: [2, 3], expected: 5}])}. Use raises instead of expected to check exceptions. Docstring examples are detected automatically. Tests execute only in the sandbox.</p>
        <button
          onClick={handleGenerateTest}
          disabled={generating || verifying || !targetFile || !sourceText.trim()}
          className="btn-primary"
        >
          {generating ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Analyzing AST & Synthesizing Assertions...</span>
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
        <div className="p-3.5 bg-rose-50 dark:bg-workspace-surface border border-rose-200 dark:border-workspace-line rounded-xl text-rose-700 dark:text-workspace-error text-xs">
          {error}
        </div>
      )}

      {(generatedTest as any)?.coverage && <div className="vercel-card p-4 text-sm space-y-2">
        <strong>{(generatedTest as any).coverage.behavioral_cases} behavioral cases; {(generatedTest as any).coverage.doctest_contracts} docstring contracts</strong>
        <p>{((generatedTest as any).coverage.limitations || []).join(' ')}</p>
      </div>}

      {/* Split View: Generated Test Preview + Sandbox Terminal */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left: Code Preview */}
        <div className="vercel-card p-6 flex flex-col space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <span className="text-xs font-bold text-slate-900 dark:text-workspace-ink uppercase tracking-wider flex items-center space-x-2">
              <FileCode className="w-4 h-4 text-slate-700 dark:text-workspace-secondary" />
              <span>Generated Unit Test Suite</span>
            </span>
            {generatedTest && (
              <button
                onClick={handleCopyCode}
                className="flex items-center space-x-1 text-xs rm-muted hover:text-slate-900 dark:hover:text-workspace-ink transition font-medium"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Test'}</span>
              </button>
            )}
          </div>

          {!generatedTest ? (
            <div className="py-24 text-center rm-muted text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-workspace-raised flex items-center justify-center rm-muted">
                <FlaskConical className="w-6 h-6 rm-muted" />
              </div>
              <p className="max-w-xs rm-muted">
                Click &quot;Generate Test Suite&quot; above to produce regression assertions.
              </p>
            </div>
          ) : (
            <div className="space-y-3 flex-1 flex flex-col">
              <div className="text-xs font-mono text-slate-700 dark:text-workspace-secondary font-semibold">
                {generatedTest.primary_test_path}
              </div>
              <pre className="p-4 bg-slate-900 border border-slate-800 rounded-2xl font-mono text-xs text-slate-100 overflow-x-auto whitespace-pre-wrap leading-relaxed flex-1">
                {generatedTest.primary_test_code}
              </pre>

              <button
                onClick={handleRunVerification}
                disabled={verifying}
                className="btn-primary w-full"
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
        <div className="vercel-card p-6 flex flex-col space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-workspace-line">
            <h3 className="text-sm font-bold text-slate-900 dark:text-workspace-ink flex items-center space-x-2">
              <Terminal className="w-4 h-4 text-emerald-600 dark:text-workspace-success" />
              <span>Sandbox Execution Console</span>
            </h3>
            {verificationResult && (
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold uppercase border ${
                verificationResult.status === 'PASSED'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-workspace-surface dark:text-workspace-success border-emerald-200 dark:border-workspace-line'
                  : verificationResult.status === 'BLOCKED'
                  ? 'bg-rose-50 text-rose-700 dark:bg-workspace-surface dark:text-workspace-error border-rose-200 dark:border-workspace-line'
                  : 'bg-amber-50 text-amber-700 dark:bg-workspace-surface dark:text-workspace-warning border-amber-200 dark:border-workspace-line'
              }`}>
                {verificationResult.status}
              </span>
            )}
          </div>

          {!verificationResult ? (
            <div className="py-24 text-center rm-muted text-xs flex flex-col items-center justify-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-workspace-raised flex items-center justify-center rm-muted">
                <Terminal className="w-6 h-6 rm-muted" />
              </div>
              <p className="max-w-xs rm-muted">
                Run verification to execute tests in an isolated Docker container sandbox.
              </p>
            </div>
          ) : (
            <div className="space-y-3 flex-1 flex flex-col text-xs font-mono">
              {/* Telemetry Row */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line rounded-2xl">
                  <span className="text-[10px] rm-muted uppercase font-semibold">Exit Code</span>
                  <div className={`font-bold text-base mt-0.5 ${verificationResult.exit_code === 0 ? 'text-emerald-600 dark:text-workspace-success' : 'text-rose-600 dark:text-workspace-error'}`}>
                    {verificationResult.exit_code ?? 'Unavailable'}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line rounded-2xl">
                  <span className="text-[10px] rm-muted uppercase font-semibold">Duration</span>
                  <div className="text-slate-900 dark:text-workspace-ink font-bold text-base mt-0.5">
                    {verificationResult.duration_seconds}s
                  </div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-workspace-raised border border-slate-100 dark:border-workspace-line rounded-2xl">
                  <span className="text-[10px] rm-muted uppercase font-semibold">Sandbox Mode</span>
                  <div className="text-slate-900 dark:text-workspace-ink font-bold text-base mt-0.5">
                    {verificationResult.docker_active ? 'Ephemeral Docker' : 'Blocked'}
                  </div>
                </div>
              </div>

              {/* Terminal Log Output */}
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl text-slate-100 flex-1 overflow-auto whitespace-pre-wrap leading-relaxed max-h-72">
                {verificationResult.output}
              </div>

              {verificationResult.status === 'BLOCKED' && (
                <div className="p-4 bg-rose-50 dark:bg-workspace-surface border border-rose-200 dark:border-workspace-line rounded-2xl text-rose-700 dark:text-workspace-error text-xs space-y-3">
                  <div className="flex items-center space-x-2 font-bold">
                    <AlertOctagon className="w-4 h-4 shrink-0 text-rose-600 dark:text-workspace-error" />
                    <span>Docker Container Sandbox Unavailable (Reported as BLOCKED)</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-workspace-secondary leading-relaxed font-sans">
                    RepoMind enforces zero simulated executions. To prevent unisolated host contamination, tests must execute inside disposable Docker containers with memory quotas (<span className="text-slate-900 dark:text-workspace-ink font-mono font-semibold">512MB</span>) and CPU limits (<span className="text-slate-900 dark:text-workspace-ink font-mono font-semibold">1.0</span>).
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      onClick={handleStartDocker}
                      disabled={startingDocker}
                      className="btn-primary"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${startingDocker ? 'animate-spin' : ''}`} />
                      <span>{startingDocker ? 'Starting Docker Desktop Engine...' : 'Launch Docker Desktop Sandbox'}</span>
                    </button>
                    <span className="text-xs rm-muted font-sans">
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
