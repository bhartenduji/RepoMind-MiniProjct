import { useState, useEffect, useRef } from 'react';
import { api } from './api';
import type { AnalysisResponse, EvidenceItem } from '../types';

interface WorkflowStepItem {
  id: string;
  phase: string;
  agent: string;
  status: 'pending' | 'running' | 'success' | 'failed' | 'degraded' | 'skipped';
  summary: string;
  pytestOutput?: string;
  cases?: Array<{ id: string; outcome: string }>;
}

export function useWorkspaceWorkflow(selectedRepoId: string) {
  const [prompt, setPrompt] = useState('');
  const [useCloud, setUseCloud] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [retrievalMode, setRetrievalMode] = useState<'hybrid' | 'vector' | 'graph'>('hybrid');
  const [analysisResult, setAnalysisResult] = useState<AnalysisResponse | null>(null);
  const [steps, setSteps] = useState<WorkflowStepItem[]>([]);
  const [selectedEvidence, setSelectedEvidence] = useState<EvidenceItem | null>(null);
  const [approvalStatus, setApprovalStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [proposedDiff, setProposedDiff] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'agent_trace' | 'evidence' | 'diff'>('agent_trace');
  const [error, setError] = useState<string | null>(null);

  const initialPhases: Omit<WorkflowStepItem, 'status'>[] = [
    { id: '1', phase: 'PLAN', agent: 'ChangePlannerAgent', summary: 'Formulating step execution graph & goal decomposition' },
    { id: '2', phase: 'EXPLORE', agent: 'RepositoryExplorerAgent', summary: 'Searching repository AST & semantic embeddings' },
    { id: '3', phase: 'ANALYZE', agent: 'BugOrArchAnalystAgent', summary: 'Investigating structural logic & dependency constraints' },
    { id: '4', phase: 'TEST_GEN', agent: 'TestGeneratorAgent', summary: 'Synthesizing assertion suite adhering to pytest conventions' },
    { id: '5', phase: 'REVIEW', agent: 'CodeReviewerAgent', summary: 'Inspecting patch for security anti-patterns & complexity' },
    { id: '6', phase: 'VERIFY', agent: 'DockerSandboxVerifier', summary: 'Running verification test suite in sandbox' },
  ];

  const active = useRef(false);
  const [proposalId, setProposalId] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [requestText, setRequestText] = useState('');
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  async function decide(action: 'approve' | 'reject') {
    if (!proposedDiff || deciding) return;
    setDeciding(true);
    try {
      const id = proposalId || (await api.reviews.createProposal(selectedRepoId, proposedDiff, requestText)).proposal_id;
      setProposalId(id);
      const saved = await api.reviews.decideProposal(id, action);
      setApprovalStatus(saved.status === 'APPROVED' ? 'approved' : 'rejected');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record the review decision.');
    } finally {
      setDeciding(false);
    }
  }

  const handleRunTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    if (!selectedRepoId) {
      setError('Please select or register a repository in the header first.');
      return;
    }

    setExecuting(true);
    setRequestText(prompt);
    setProposalId('');
    setSelectedEvidence(null);
    setError(null);
    setAnalysisResult(null);
    setProposedDiff(null);
    setApprovalStatus('pending');

    const stagedSteps: WorkflowStepItem[] = initialPhases.map((p) => ({
      ...p,
      status: 'pending',
    }));
    stagedSteps[0].status = 'running';
    setSteps([...stagedSteps]);

    try {
      // 1. Initiate Real Multi-Agent Workflow in Backend
      const wfCreation = await api.workflows.create({
        repository_id: selectedRepoId,
        request: prompt,
      });

      // 2. Fetch Knowledge Grounding in parallel
      const askPromise = api.analysis.ask({
        repository_id: selectedRepoId,
        question: prompt,
        retrieval_mode: retrievalMode,
        top_k: 6,
        use_llm: useCloud,
      }).then(value => ({ value, error: '' }), reason => ({ value: null, error: String(reason.message || reason) }));

      let terminal = false;
      const deadline = Date.now() + 315000;
      while (active.current && Date.now() < deadline) {
        const wf = await api.workflows.get(wfCreation.workflow_id);
        if (!active.current) return;
        const outputs = wf.agent_outputs || {};
        const agents = [outputs.change_planner, outputs.repository_explorer,
          outputs.bug_analyst || outputs.architecture_analyst, outputs.test_generator, outputs.code_reviewer];
        agents.forEach((output, index) => {
          if (!output) return;
          const step = stagedSteps[index];
          step.status = ['success', 'degraded', 'skipped', 'failed'].includes(output.status) ? output.status : 'pending';
          step.agent = output.agent_name || step.agent;
          step.summary = output.errors?.[0] || output.warnings?.[0] || output.summary ||
            output.findings?.[0]?.message || (output.findings?.length || 0) + ' findings reported.';
        });
        const verification = wf.verification_results;
        if (verification?.status) {
          const step = stagedSteps[5];
          const counts = verification.test_summary;
          step.status = verification.passed ? 'success' : ['BLOCKED', 'SKIPPED'].includes(verification.status) ? 'skipped' : 'failed';
          step.summary = counts && verification.status !== 'BLOCKED'
            ? `${counts.passed} passed · ${counts.failed} failed · ${counts.skipped} skipped · ${counts.errors} errors`
            : verification.error_message || verification.status + ' · ' + verification.tests_executed + ' tests executed.';
          step.cases = counts?.cases;
          step.pytestOutput = verification.output_log;
        }
        terminal = ['completed', 'failed', 'cancelled'].includes(wf.status);
        if (terminal) {
          for (const step of stagedSteps) {
            if (step.status !== 'running' && step.status !== 'pending') continue;
            step.status = 'skipped';
            step.summary = 'No result reported for this stage.';
          }
          if (wf.status !== 'completed') setError(wf.report?.error || 'Workflow ' + wf.status + '.');
          const changes = wf.proposed_changes;
          const testDiffs = changes?.tests?.filter(test => test.code && test.test_path).map(test => {
            const lines = test.code.trimEnd().split(/\r?\n/);
            return ['--- /dev/null', '+++ b/' + test.test_path, '@@ -0,0 +1,' + lines.length + ' @@',
              ...lines.map(line => '+' + line)].join('\n');
          });
          setProposedDiff(changes?.diff || changes?.diff_text || testDiffs?.join('\n') || null);
        }
        setSteps(stagedSteps.map(step => ({ ...step })));
        if (terminal) break;
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      if (!active.current) return;
      if (!terminal) throw new Error('Timed out waiting for workflow ' + wfCreation.workflow_id + '.');
      const { value: res, error: retrievalError } = await askPromise;
      if (retrievalError) setError(current => [current, retrievalError].filter(Boolean).join(' '));
      if (res) {
        setAnalysisResult(res);
        if (res.evidence && res.evidence.length > 0) {
          setSelectedEvidence(res.evidence[0]);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Execution error during multi-agent analysis');
      const runningIdx = stagedSteps.findIndex(s => s.status === 'running');
      if (runningIdx !== -1) {
        stagedSteps[runningIdx].status = 'failed';
        stagedSteps[runningIdx].summary = `Execution error: ${err.message}`;
        setSteps([...stagedSteps]);
      }
    } finally {
      setExecuting(false);
    }
  };

  return {
    prompt, setPrompt, useCloud, setUseCloud, executing, retrievalMode, setRetrievalMode,
    initialPhases, analysisResult, steps, selectedEvidence, setSelectedEvidence, approvalStatus, proposedDiff,
    activeTab, setActiveTab, error, deciding, decide, handleRunTask,
  };
}
