'use client';

interface TransformStep {
  type: 'filter' | 'map' | 'sort' | 'limit';
  expression: string;
}

interface Props {
  steps: TransformStep[];
  onChange: (steps: TransformStep[]) => void;
}

const STEP_TYPES: TransformStep['type'][] = ['filter', 'map', 'sort', 'limit'];

export default function TransformEditor({ steps, onChange }: Props) {
  function addStep() {
    onChange([...steps, { type: 'filter', expression: '' }]);
  }

  function updateStep(i: number, patch: Partial<TransformStep>) {
    onChange(steps.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  }

  function removeStep(i: number) {
    onChange(steps.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Transform pipeline</h3>
        <button
          type="button"
          onClick={addStep}
          className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
        >
          + Step
        </button>
      </div>

      {steps.length === 0 && (
        <p className="text-muted-foreground text-xs">No transforms. Data passes through unchanged.</p>
      )}

      <ol className="space-y-2">
        {steps.map((step, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static reorder not needed here
          <li key={i} className="flex items-center gap-2 rounded border border-gray-200 p-2">
            <span className="w-5 text-center text-xs text-gray-400">{i + 1}</span>
            <select
              value={step.type}
              onChange={(e) => updateStep(i, { type: e.target.value as TransformStep['type'] })}
              className="rounded border border-gray-300 px-2 py-1 text-xs"
            >
              {STEP_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input
              type="text"
              value={step.expression}
              onChange={(e) => updateStep(i, { expression: e.target.value })}
              placeholder={step.type === 'limit' ? '10' : 'expression'}
              className="flex-1 rounded border border-gray-300 px-2 py-1 text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => removeStep(i)}
              className="text-xs text-red-600 hover:underline"
            >
              ✕
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
