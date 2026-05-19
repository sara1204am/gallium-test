'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { TranslationEditor } from './TranslationEditor';
import { LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';

interface TranslationCellProps {
  field: 'name' | 'description' | 'label';
  context?: string;
  initialTranslations?: Record<string, string> | null;
  currentLocale?: string;
  onChange?: (translations: Record<string, string>, sourceLang: string) => void;
  compact?: boolean;
}

export function TranslationCell({
  field,
  context,
  initialTranslations,
  currentLocale = 'es',
  onChange,
  compact = false,
}: TranslationCellProps) {
  const t = useTranslations('catalogTranslation');
  const [editing, setEditing] = useState(false);

  const displayValue = initialTranslations?.[currentLocale]
    ?? Object.values(initialTranslations ?? {})[0]
    ?? '';

  if (compact && !editing) {
    const hasAllTranslations = initialTranslations
      && Object.keys(initialTranslations).length >= 3;

    return (
      <div
        onClick={() => setEditing(true)}
        style={{ cursor: 'pointer', minHeight: 24 }}
        title={t('cell.clickToEdit')}
      >
        <span style={{ fontSize: 14 }}>{displayValue || <span style={{ color: 'var(--color-muted)' }}>—</span>}</span>
        {initialTranslations && (
          <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--color-muted)' }}>
            {t('cell.langCount', { count: Object.keys(initialTranslations).length })}
          </span>
        )}
        {!hasAllTranslations && displayValue && (
          <span title={t('cell.missingLanguages')} style={{ marginLeft: 4, fontSize: 12 }}>⚠️</span>
        )}
      </div>
    );
  }

  if (compact) {
    return (
      <TranslationEditor
        field={field}
        label=""
        context={context}
        initialTranslations={initialTranslations}
        defaultSourceLang={currentLocale as Locale}
        onChange={onChange}
        maxLength={255}
      />
    );
  }

  return (
    <TranslationEditor
      field={field}
      label=""
      context={context}
      initialTranslations={initialTranslations}
      defaultSourceLang={currentLocale as Locale}
      onChange={onChange}
      maxLength={255}
    />
  );
}
