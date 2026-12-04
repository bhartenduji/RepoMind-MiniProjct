import { Code2, GitFork, ShieldCheck } from 'lucide-react';

export function RepositoryCube({ compact = false }: { compact?: boolean }) {
  return <div aria-hidden="true" className={compact ? 'repo-cube-scene compact' : 'repo-cube-scene'}>
    <div className="repo-cube-base" />
    <div className="repo-cube-orbit"><i/><i/><i/></div>
    <div className="repo-cube-body">
      <div className="repo-cube-top"/>
      <div className="repo-cube-front">{compact ? <GitFork/> : <Code2/>}</div>
      <div className="repo-cube-side"/>
    </div>
    {!compact && <ShieldCheck className="repo-cube-shield"/>}
  </div>;
}
