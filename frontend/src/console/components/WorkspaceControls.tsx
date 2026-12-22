import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Code2, Layers, Settings2 } from 'lucide-react';
import type { RepositoryItem } from '../types';
import { GlassCard, PillButton } from './Primitives';

const workspaces = {
  Repositories: {
    icon: Settings2,
    actions: [
      ['Repository Office', '/#admin-controls', 'Explore the office, inspect repositories, and manage scans.'],
      ['Repository catalog', '/repositories', 'Inspect indexing and parser diagnostics.'],
      ['System settings', '/settings', 'Check engine health and service availability.'],
    ],
  },
  Analysis: {
    icon: Layers,
    actions: [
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
type Category = keyof typeof workspaces;
type Props = {
  repo?: RepositoryItem;
  busy: boolean;
  add: () => void;
  scan: () => void;
};

export function WorkspaceControls({ repo, busy, add, scan }: Props) {
  const [category, setCategory] = useState<Category>('Repositories');
  return <GlassCard className="rm-controls">
    <section aria-labelledby="controls-heading">
      <div className="rm-controls-head">
        <h2 id="controls-heading">Workspace controls</h2>
        <div role="group" aria-label="Choose workflow">
          {(Object.keys(workspaces) as Category[]).map(name => {
            const Icon = workspaces[name].icon;
            return <button key={name} aria-pressed={name === category} onClick={() => setCategory(name)}>
              <Icon size={16}/>{name}
            </button>;
          })}
        </div>
      </div>
      <div className="rm-control-links">
        {workspaces[category].actions.map(([name, path, description]) =>
          <Link key={path} to={path}><strong>{name}<ArrowUpRight size={15}/></strong><span>{description}</span></Link>
        )}
      </div>
      {category === 'Repositories' && <div className="rm-control-footer">
        <span>{repo?.name || 'No repository selected'}</span>
        <PillButton secondary onClick={add}>Add repository</PillButton>
        <PillButton disabled={busy || !repo || repo.is_demo} onClick={scan}>{busy ? 'Scanning…' : 'Scan repository'}</PillButton>
      </div>}
    </section>
  </GlassCard>;
}
