'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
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
    <div className="form-suggest">
      <Button
        type="button"
        onClick={onFetch}
        disabled={loading}
        size="small"
        text
        icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
        label={t('suggest')}
        tooltip={t('tooltip')}
        tooltipOptions={{ position: 'top' }}
      />
      {open && (
        <div className="form-suggest-pop" role="listbox">
          {error && <div className="form-field-error">{formatError(new Error(error))}</div>}
          {suggestions && suggestions.length === 0 && (
            <div className="form-field-help">{t('noSuggestions')}</div>
          )}
          {suggestions?.map((s) => (
            <Button
              key={s.value}
              type="button"
              text
              role="option"
              onClick={() => accept(s.value)}
              className="form-suggest-item"
            >
              <span>{s.value}</span>
              <span className="form-suggest-confidence">{Math.round(s.confidence * 100)}%</span>
            </Button>
          ))}
          <Button
            type="button"
            onClick={() => setOpen(false)}
            size="small"
            text
            label={t('dismiss')}
          />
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
