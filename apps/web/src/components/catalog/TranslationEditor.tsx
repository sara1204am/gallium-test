'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Flag } from '@/components/Flag';
import { useCatalogTranslation, LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';

interface TranslationEditorProps {
  field: 'name' | 'description' | 'label';
  label: string;
  context?: string;
  initialTranslations?: Record<string, string> | null;
  defaultSourceLang?: Locale;
  onChange?: (translations: Record<string, string>, sourceLang: string) => void;
  maxLength?: number;
  multiline?: boolean;
}

export function TranslationEditor({
  field,
  label,
  context,
  initialTranslations,
  defaultSourceLang = 'es',
  onChange,
  maxLength = 5000,
  multiline = false,
}: TranslationEditorProps) {
  const {
    sourceLang,
    sourceText,
    translations,
    isTranslating,
    suggestions,
    ALL_LOCALES,
    handleSourceChange,
    reTranslate,
    loadSuggestions,
    clearSuggestions,
    setTranslationManual,
    getAllTranslations,
    setSourceText,
  } = useCatalogTranslation({ field, context, initialTranslations, defaultSourceLang });

  const t = useTranslations('catalogTranslation');
  const [activeLocale, setActiveLocale] = useState<Locale>(defaultSourceLang);
  const [showAll, setShowAll] = useState(false);

  const handleTextChange = (locale: Locale, value: string) => {
    if (locale === sourceLang) {
      setSourceText(value);
      handleSourceChange(value, locale);
    } else {
      setTranslationManual(locale, value);
    }
    onChange?.(getAllTranslations(), sourceLang);
  };

  const handleBlur = () => {
    onChange?.(getAllTranslations(), sourceLang);
  };

  const statusIcon = (locale: Locale): string => {
    if (locale === sourceLang) return '✏️';
    const entry = translations[locale];
    if (!entry || !entry.value) return '⚠️';
    if (entry.status === 'pending') return '⏳';
    if (entry.status === 'ai') return '🤖';
    if (entry.status === 'manual') return '✏️';
    return '⚠️';
  };

  const statusTitle = (locale: Locale): string => {
    if (locale === sourceLang) return t('editor.statusSource');
    const entry = translations[locale];
    if (!entry || !entry.value) return t('editor.statusMissingFallback');
    if (entry.status === 'pending') return t('editor.statusPending');
    if (entry.status === 'ai') return t('editor.statusAi');
    if (entry.status === 'manual') return t('editor.statusManual');
    return t('editor.statusMissing');
  };

  const inputStyles: React.CSSProperties = {
    width: '100%',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    fontSize: 14,
    boxSizing: 'border-box',
    background: 'var(--color-surface, #fff)',
    color: 'var(--color-fg)',
  };

  const renderField = (locale: Locale) => {
    const config = LOCALE_CONFIG[locale];
    const isSource = locale === sourceLang;
    const value = isSource ? sourceText : translations[locale]?.value ?? '';

    return (
      <div key={locale} style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <span style={{ display: 'inline-block', minWidth: 28 }} title={config.label}>
            <Flag code={locale} height={18} title={config.label} />
          </span>
          <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{config.label}</span>
          <span title={statusTitle(locale)} style={{ fontSize: 14, marginLeft: 4 }}>
            {statusIcon(locale)}
          </span>
          {isSource && (
            <span style={{ fontSize: 11, background: '#dbeafe', color: '#1e40af', padding: '1px 6px', borderRadius: 4 }}>
              {t('editor.sourceBadge')}
            </span>
          )}
          {isTranslating && !isSource && translations[locale]?.status === 'pending' && (
            <span style={{ fontSize: 11, color: '#2563eb' }}>{t('editor.translatingInline')}</span>
          )}
          <div style={{ flex: 1 }} />
          {!isSource && (
            <button
              type="button"
              onClick={() => loadSuggestions(locale)}
              style={suggestionBtnStyle}
              title={t('editor.suggestTitle')}
            >
              ✨ {t('editor.suggestLabel')}
            </button>
          )}
          {value && (
            <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
              {value.length}{maxLength ? `/${maxLength}` : ''}
            </span>
          )}
        </div>
        {multiline ? (
          <textarea
            value={value}
            onChange={(e) => handleTextChange(locale, e.target.value)}
            onBlur={handleBlur}
            maxLength={maxLength}
            dir={config.dir}
            style={{ ...inputStyles, resize: 'vertical', minHeight: 60, ...(config.dir === 'rtl' ? { textAlign: 'right' as const } : {}) }}
            placeholder={isSource ? t('editor.placeholderSource', { label: label.toLowerCase() }) : t('editor.placeholderTarget', { lang: config.label })}
          />
        ) : (
          <input
            type="text"
            value={value}
            onChange={(e) => handleTextChange(locale, e.target.value)}
            onBlur={handleBlur}
            maxLength={maxLength}
            dir={config.dir}
            style={{ ...inputStyles, ...(config.dir === 'rtl' ? { textAlign: 'right' as const } : {}) }}
            placeholder={isSource ? t('editor.placeholderSource', { label: label.toLowerCase() }) : t('editor.placeholderTarget', { lang: config.label })}
          />
        )}
        {suggestions[locale] && suggestions[locale].length > 0 && (
          <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {suggestions[locale].map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  handleTextChange(locale, s);
                  clearSuggestions(locale);
                }}
                style={suggestionChipStyle}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {locale === 'ar' && value && (
          <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 2 }}>
            {t('editor.rtlPreviewLabel')} <span dir="rtl" style={{ fontSize: 18 }}>{value}</span>
          </div>
        )}
      </div>
    );
  };

  const visibleLocales = showAll ? ALL_LOCALES : [activeLocale];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{label}</span>
        <div style={{ flex: 1 }} />
        {isTranslating && (
          <span style={{ fontSize: 12, color: '#2563eb' }}>🔄 {t('editor.translatingSpinner')}</span>
        )}
        <button type="button" onClick={reTranslate} disabled={isTranslating} style={actionBtnStyle} title={t('editor.retranslateTitle')}>
          🔄 {t('editor.retranslateLabel')}
        </button>
      </div>

      {/* Language tabs */}
      <div style={{ display: 'flex', gap: 2, marginBottom: 8, flexWrap: 'wrap' }}>
        {ALL_LOCALES.map((locale) => {
          const isActive = activeLocale === locale;
          const isSource = locale === sourceLang;
          const entry = translations[locale];
          const hasValue = locale === sourceLang ? !!sourceText : !!entry?.value;
          return (
            <button
              key={locale}
              type="button"
              onClick={() => {
                setActiveLocale(locale);
                setShowAll(false);
              }}
              style={{
                ...tabStyle,
                background: isActive ? 'var(--color-primary)' : 'transparent',
                color: isActive ? 'var(--color-primary-fg, #fff)' : 'var(--color-muted)',
                border: isActive ? '1px solid var(--color-primary)' : '1px solid var(--color-border)',
                opacity: hasValue ? 1 : 0.5,
              }}
              title={`${LOCALE_CONFIG[locale].label}${isSource ? ` (${t('editor.sourceParenthetical')})` : ''}${hasValue ? '' : ` — ${t('editor.noTranslation')}`}`}
            >
              <Flag code={locale} height={14} title={LOCALE_CONFIG[locale].label} />
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          style={{ ...tabStyle, border: '1px dashed var(--color-border)', color: 'var(--color-muted)' }}
        >
          {showAll ? `▲ ${t('editor.collapse')}` : `▼ ${t('editor.showAll')}`}
        </button>
      </div>

      {showAll ? (
        ALL_LOCALES.map(renderField)
      ) : (
        renderField(activeLocale)
      )}
    </div>
  );
}

const tabStyle: React.CSSProperties = {
  padding: '4px 10px',
  fontSize: 12,
  fontWeight: 500,
  borderRadius: 'var(--radius)',
  cursor: 'pointer',
};

const actionBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius)',
  padding: '4px 10px',
  fontSize: 12,
  cursor: 'pointer',
  color: 'var(--color-muted)',
};

const suggestionBtnStyle: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius)',
  padding: '2px 8px',
  fontSize: 11,
  cursor: 'pointer',
  color: '#7c3aed',
};

const suggestionChipStyle: React.CSSProperties = {
  background: '#f5f3ff',
  border: '1px solid #e0d7fc',
  borderRadius: 'var(--radius)',
  padding: '3px 10px',
  fontSize: 12,
  cursor: 'pointer',
  color: '#5b21b6',
};
