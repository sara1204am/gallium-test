'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ExtractedField, FieldSpec } from '@/hooks/useVoiceFill';
import { AppDialog } from '@/components/ui/AppDialog';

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
  const t = useTranslations('voiceFill');
  const fieldMap = Object.fromEntries(fields.map((f) => [f.key, f]));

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
    <AppDialog
      visible
      onHide={onCancel}
      header={t('confirmTitle')}
      style={{ width: 'min(480px, 95vw)' }}
    >
      <p className="text-sm text-[var(--color-muted,#475569)] mb-3">{t('confirmHint')}</p>

      <div className="px-3 py-2 mb-3 rounded border border-[var(--color-border)] bg-[var(--color-surface,#f9fafb)]">
        <p className="text-xs uppercase tracking-wide text-[var(--color-muted,#6b7280)] mb-1">
          {t('transcriptLabel')}
        </p>
        <p className="text-sm italic">&quot;{transcript}&quot;</p>
      </div>

      <div className="space-y-3 max-h-64 overflow-y-auto">
        {extracted.map((e) => {
          const fieldDef = fieldMap[e.key];
          return (
            <div key={e.key} className="flex items-start gap-3">
              <input
                type="checkbox"
                id={`vf-${e.key}`}
                checked={selected.has(e.key)}
                onChange={() => toggleSelect(e.key)}
                className="mt-1 h-4 w-4 rounded border-[var(--color-border)] text-[var(--color-primary,#2563eb)]"
              />
              <div className="flex-1 min-w-0">
                <label
                  htmlFor={`vf-${e.key}`}
                  className="block text-xs font-medium text-[var(--color-fg,#111)] mb-1"
                >
                  {fieldDef?.label ?? e.key}
                  <span className="ml-2 text-[var(--color-muted,#6b7280)] font-normal">
                    {Math.round(e.confidence * 100)}% {t('confidenceLabel')}
                  </span>
                </label>
                <input
                  type="text"
                  value={values[e.key] ?? ''}
                  onChange={(ev) =>
                    setValues((prev) => ({ ...prev, [e.key]: ev.target.value }))
                  }
                  disabled={!selected.has(e.key)}
                  className="w-full text-sm border border-[var(--color-border)] rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#2563eb)] disabled:opacity-50"
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-[var(--color-border)] flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm rounded-lg border border-[var(--color-border)] text-[var(--color-fg,#111)] hover:bg-[var(--color-surface,#f9fafb)] transition-colors"
        >
          {t('cancel')}
        </button>
        <button
          type="button"
          onClick={handleApply}
          disabled={selected.size === 0}
          className="px-4 py-2 text-sm rounded-lg bg-[var(--color-primary,#2563eb)] text-white hover:opacity-90 disabled:opacity-50 transition-colors"
        >
          {t('apply', { count: selected.size })}
        </button>
      </div>
    </AppDialog>
  );
}
