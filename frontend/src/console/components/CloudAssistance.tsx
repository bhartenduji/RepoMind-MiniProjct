import type { LLMExplanation } from '../types';

export function CloudAssistanceOption({ checked, onChange, disabled, shared }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  shared: string;
}) {
  return (
    <label className="flex items-start gap-2 text-xs rm-muted">
      <input type="checkbox" className="mt-0.5 accent-teal-600" checked={checked}
        disabled={disabled} onChange={event => onChange(event.target.checked)} />
      <span><strong>Use cloud LLM for this run</strong><br />{shared}</span>
    </label>
  );
}

export function CloudAssistanceResult({ explanation, title = 'Cloud explanation' }: {
  explanation?: LLMExplanation | null;
  title?: string;
}) {
  if (!explanation) return null;

  const provider = explanation.provider === 'gemini' ? 'Gemini' : 'OpenAI';
  return (
    <section className="rounded-xl border p-3 text-xs space-y-2"
      style={{ background: 'var(--wash)', borderColor: 'var(--line)' }}>
      <h4 className="font-semibold">{title}</h4>
      {explanation.status === 'completed' ? (
        <>
          <p className="rm-muted">{provider} · {explanation.model}</p>
          <p className="whitespace-pre-wrap break-words">{explanation.text}</p>
        </>
      ) : (
        <p className="rm-muted" role="status">
          {explanation.status === 'not_configured'
            ? 'Cloud assistance needs a provider, model, and API key. Your local result is shown here.'
            : 'The provider could not return an explanation. Your local result is shown here.'}
        </p>
      )}
    </section>
  );
}
