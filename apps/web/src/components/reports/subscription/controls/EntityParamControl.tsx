'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { AutoComplete, type AutoCompleteCompleteEvent } from 'primereact/autocomplete';
import { getEntitySource, formatEntityLabel, searchEntityCached } from '../entity-sources';

interface EntityRow extends Record<string, unknown> { __label?: string }

export function EntityParamControl({
  source,
  value,
  selectedLabel,
  onChange,
}: {
  source: string | undefined;
  value: string;                 // canonical id stored in params
  selectedLabel?: string;        // label to show for an already-selected value
  onChange: (value: string) => void;
}) {
  const t = useTranslations('reports.subscriptions.wizard');
  const src = getEntitySource(source);
  // AutoComplete holds either a typed string or a selected row object.
  const [selection, setSelection] = useState<EntityRow | string>(
    value && selectedLabel ? { __label: selectedLabel } : '',
  );
  const [suggestions, setSuggestions] = useState<EntityRow[]>([]);

  const complete = async (e: AutoCompleteCompleteEvent) => {
    if (!src) { setSuggestions([]); return; }
    const rows = await searchEntityCached(src, e.query);
    setSuggestions(rows.map((r) => ({ ...r, __label: formatEntityLabel(src.labelTemplate, r) })));
  };

  return (
    <AutoComplete
      value={selection}
      suggestions={suggestions}
      completeMethod={(e) => { void complete(e); }}
      field="__label"
      delay={300}
      dropdown={!!src}
      placeholder={t('entitySearchPlaceholder')}
      className="w-full text-sm"
      inputClassName="w-full text-sm"
      onChange={(e) => {
        const v = e.value as EntityRow | string;
        setSelection(v);
        if (v && typeof v === 'object' && src) {
          onChange(String(v[src.valueField] ?? ''));
        } else {
          // user is typing a fresh query → no committed id yet
          onChange('');
        }
      }}
    />
  );
}
