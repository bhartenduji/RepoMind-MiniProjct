import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Code2, Layers, Settings2 } from 'lucide-react';
import type { RepositoryItem } from '../types';
import { GlassCard, PillButton } from './Primitives';

const workspaces = {
  Admin: {
    icon: Settings2,
    actions: [
      ['Admin / Team Lead', '/#admin-controls', 'Explore the office, inspect repositories, and manage scans.'],
      ['Repository catalog', '/repositories', 'Inspect indexing and parser diagnostics.'],
      ['System settings', '/settings', 'Check engine health and service availability.'],
    ],
  },
  Leader: {
    icon: Layers,
    actions: [
      ['Team workspace', '/#admin-controls', 'Open the 3D office and repository details.'],
      ['Reports', '/reports', 'Review repository health and export findings.'],
      ['Impact and risk', '/impact-risk', 'Assess the reach of a proposed change.'],
      ['Workspace Studio', '/workspace', 'Run and inspect engineering workflows.'],
    ],
  },
  Developer: {
    icon: Code2,
    actions: [
      ['Patch intelligence', '/patch-intelligence', 'Analyze a proposed patch.'],
      ['Bug investigation', '/bug-investigation', 'Trace symptoms to source files.'],
      ['Code review', '/code-review', 'Inspect complexity and review findings.'],
      ['Verification', '/verification', 'Generate tests and verify a change.'],
    ],
  },
};
type Role = keyof typeof workspaces;
type Props = {
  repo?: RepositoryItem;
  busy: boolean;
  add: () => void;
  scan: () => void;
};

export function WorkspaceControls({ repo, busy, add, scan }: Props) {
  const [role, setRole] = useState<Role>('Admin');
  return <GlassCard className="rm-controls">
    <section aria-labelledby="controls-heading">
      <div className="rm-controls-head">
        <h2 id="controls-heading">Workspace controls</h2>
        <div role="group" aria-label="Choose workflow">
          {(Object.keys(workspaces) as Role[]).map(name => {
            const Icon = workspaces[name].icon;
            return <button key={name} aria-pressed={name === role} onClick={() => setRole(name)}>
              <Icon size={16}/>{name}
            </button>;
          })}
        </div>
      </div>
      <div className="rm-control-links">
        {workspaces[role].actions.map(([name, path, description]) =>
          <Link key={path} to={path}><strong>{name}<ArrowUpRight size={15}/></strong><span>{description}</span></Link>
        )}
      </div>
      {role === 'Admin' && <div className="rm-control-footer">
        <span>{repo?.name || 'No repository selected'}</span>
        <PillButton secondary onClick={add}>Add repository</PillButton>
        <PillButton disabled={busy || !repo} onClick={scan}>{busy ? 'Scanning…' : 'Scan repository'}</PillButton>
      </div>}
    </section>
  </GlassCard>;
}
