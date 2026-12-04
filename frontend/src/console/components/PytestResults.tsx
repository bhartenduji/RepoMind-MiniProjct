export function PytestResults({ cases, output }: {
  cases?: Array<{ id: string; outcome: string }>;
  output?: string;
}) {
  if (!cases?.length && !output) return null;
  return <details className="mt-2 text-xs">
    <summary className="cursor-pointer font-semibold">Pytest results{cases?.length ? ` (${cases.length})` : ''}</summary>
    <div className="mt-2 max-h-80 overflow-auto">
      {cases?.map((test, index) => <div key={index} className="mb-2">
        <strong className="mr-2 uppercase">{test.outcome}</strong>
        <code className="break-all">{test.id}</code>
      </div>)}
      {output && <details><summary className="cursor-pointer">Execution log</summary>
        <pre className="whitespace-pre-wrap break-all">{output}</pre>
      </details>}
    </div>
  </details>;
}
