import React from 'react';

export interface AnalysisProvenanceData {
  engine: string;
  engine_version: string;
  source_scope: string;
  repository_id?: string | null;
  indexed_commit?: string | null;
  index_status?: string | null;
  index_job_id?: string | null;
  indexed_at?: string | null;
  source_locations?: string[];
}

export function AnalysisProvenanceCard({ provenance }: { provenance?: AnalysisProvenanceData | null }) {
  if (!provenance) return null;
  return (
    <details className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-[11px] rm-muted">
      <summary className="cursor-pointer font-semibold rm-ink">
        Analysis provenance · {provenance.engine} {provenance.engine_version}
      </summary>
      <div className="mt-2 grid gap-1">
        <span>Source scope: <code className="rm-ink">{provenance.source_scope}</code></span>
        {provenance.repository_id && <span>Repository: <code className="rm-ink">{provenance.repository_id}</code></span>}
        {provenance.indexed_commit && <span>Indexed commit: <code className="rm-ink">{provenance.indexed_commit}</code></span>}
        {provenance.index_status && <span>Index status: {provenance.index_status.replace(/_/g, ' ')}</span>}
        {provenance.index_job_id && <span>Index job: <code className="rm-ink">{provenance.index_job_id}</code></span>}
        {provenance.indexed_at && <span>Indexed at: {new Date(provenance.indexed_at).toLocaleString()}</span>}
        {!!provenance.source_locations?.length && (
          <span>Source files: {provenance.source_locations.slice(0, 8).join(', ')}{provenance.source_locations.length > 8 ? `, and ${provenance.source_locations.length - 8} more` : ''}</span>
        )}
      </div>
    </details>
  );
}
