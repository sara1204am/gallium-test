'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { FormField } from '@ga10/shared';
import { ApiError } from '@/lib/api/client';
import { useAIAutoSuggest } from '@/hooks/useAIAutoSuggest';
import type { Suggestion } from '@/lib/api/ai';

interface Props {
  field: FormField;
  currentValue: unknown;
  allValues: Record<string, unknown>;
  onAccept: (v: string) => void;
}

export function SuggestButton({ field, currentValue, allValues, onAccept }: Props) {
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const { loading, error, fetchSuggestions, recordSelection } = useAIAutoSuggest();
  const t = useTranslations('suggestButton');

  async function onFetch() {
    const { [field.name]: _self, ...rest } = allValues;
    void _self;
    const results = await fetchSuggestions({
      fieldKey: field.name,
      fieldLabel: field.label,
      fieldType: field.type,
      currentValue: typeof currentValue === 'string' ? currentValue : '',
      context: rest,
    });
    setSuggestions(results);
    setOpen(true);
  }

  function accept(value: string) {
    onAccept(value);
    setOpen(false);
    const { [field.name]: _self, ...rest } = allValues;
    void _self;
    void recordSelection(field.name, value, rest);
  }

  return (
    <div style={styles.wrap}>
      <button
        type="button"
        onClick={onFetch}
        disabled={loading}
        style={styles.btn}
        title={t('tooltip')}
      >
        {loading ? '…' : t('suggest')}
      </button>
      {open && (
        <div style={styles.popover} role="listbox">
          {error && <div style={styles.popError}>{formatError(new Error(error))}</div>}
          {suggestions && suggestions.length === 0 && (
            <div style={styles.popMuted}>{t('noSuggestions')}</div>
          )}
          {suggestions?.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => accept(s.value)}
              style={styles.popItem}
            >
              <span style={styles.popValue}>{s.value}</span>
              <span style={styles.popConfidence}>{Math.round(s.confidence * 100)}%</span>
            </button>
          ))}
          <button type="button" onClick={() => setOpen(false)} style={styles.popClose}>
            {t('dismiss')}
          </button>
        </div>
      )}
    </div>
  );
}

function formatError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'rate_limited') return 'Slow down — try again in a minute.';
    if (e.code === 'ai_upstream') return 'AI provider could not respond. Try again.';
    if (e.code === 'ai_read_denied') return 'You do not have AI access.';
    return `Error: ${e.code}`;
  }
  return e instanceof Error ? e.message : 'Unknown error';
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { position: 'relative' },
  btn: {
    background: 'transparent',
    color: 'var(--color-muted)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '2px 8px',
    fontSize: 12,
    cursor: 'pointer',
  },
  popover: {
    position: 'absolute',
    insetInlineEnd: 0,
    top: '100%',
    marginTop: 6,
    minWidth: 260,
    maxWidth: 360,
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    boxShadow: 'var(--shadow-sm)',
    zIndex: 30,
    padding: 6,
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  popItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    background: 'transparent',
    border: '1px solid transparent',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    fontSize: 13,
    cursor: 'pointer',
    textAlign: 'start',
    width: '100%',
  },
  popValue: { flex: 1, color: 'var(--color-fg)' },
  popConfidence: { color: 'var(--color-muted)', fontSize: 12 },
  popClose: {
    background: 'transparent',
    color: 'var(--color-muted)',
    border: 'none',
    fontSize: 12,
    padding: '4px',
    cursor: 'pointer',
  },
  popError: {
    color: 'var(--color-danger)',
    fontSize: 12,
    padding: '6px 10px',
    background: '#fef2f2',
    border: '1px solid #fecaca',
    borderRadius: 'var(--radius)',
  },
  popMuted: { color: 'var(--color-muted)', fontSize: 13, padding: '6px 10px' },
};
