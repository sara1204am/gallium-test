'use client';

import { useState } from 'react';
import type { ExtractedField, FieldSpec } from '@/hooks/useVoiceFill';

interface VoiceFillConfirmModalProps {
  transcript: string;
  extracted: ExtractedField[];
  fields: FieldSpec[];
  onApply: (values: Record<string, string>) => void;
  onCancel: () => void;
}

export function VoiceFillConfirmModal({
  transcript,
  extracted,
  fields,
  onApply,
  onCancel,
}: VoiceFillConfirmModalProps) {
  const fieldMap = Object.fromEntries(fields.map((f) => [f.key, f]));

  // Local editable state — user can tweak before applying
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(extracted.map((e) => [e.key, e.value])),
  );

  const [selected, setSelected] = useState<Set<string>>(
    new Set(extracted.map((e) => e.key)),
  );

  const toggleSelect = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApply = () => {
    const out: Record<string, string> = {};
    for (const key of selected) {
      if (values[key] !== undefined) out[key] = values[key];
    }
    onApply(out);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-800">Review extracted fields</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Check the fields before applying to the form.
          </p>
        </div>

        <div className="px-6 py-3 bg-gray-50 border-b border-gray-100">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">Transcript</p>
          <p className="text-sm text-gray-600 italic">"{transcript}"</p>
        </div>

        <div className="px-6 py-4 space-y-3 max-h-64 overflow-y-auto">
          {extracted.map((e) => {
            const fieldDef = fieldMap[e.key];
            return (
              <div key={e.key} className="flex items-start gap-3">
                <input
                  type="checkbox"
                  id={`vf-${e.key}`}
                  checked={selected.has(e.key)}
                  onChange={() => toggleSelect(e.key)}
                  className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-600"
                />
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor={`vf-${e.key}`}
                    className="block text-xs font-medium text-gray-700 mb-1"
                  >
                    {fieldDef?.label ?? e.key}
                    <span className="ml-2 text-gray-400 font-normal">
                      {Math.round(e.confidence * 100)}% confidence
                    </span>
                  </label>
                  <input
                    type="text"
                    value={values[e.key] ?? ''}
                    onChange={(ev) =>
                      setValues((prev) => ({ ...prev, [e.key]: ev.target.value }))
                    }
                    disabled={!selected.has(e.key)}
                    className="w-full text-sm border border-gray-300 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-50"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={selected.size === 0}
            className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            Apply {selected.size > 0 ? `${selected.size} field${selected.size > 1 ? 's' : ''}` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
