'use client';

// Form Engine — multi-language label editor.
//
// FE-5 (field-detail panel). Edits an `I18nMap` (one input per project
// language) used for field labels, section text, and constraint messages.
// Behavioural spec: fe-form-editor.js renders every language simultaneously.

import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import type { I18nMap } from '@ga10/shared';

interface I18nLabelEditorProps {
  /** Project language codes, e.g. `['en','fr']`. */
  languages: string[];
  value: I18nMap;
  onChange: (next: I18nMap) => void;
  /** i18n key (under `formEngine.editor`) for the group caption. */
  captionKey: string;
  disabled?: boolean;
  /** Render as `<textarea>` rows instead of single-line inputs. */
  multiline?: boolean;
}

/** A stacked set of per-language text inputs bound to one `I18nMap`. */
export function I18nLabelEditor({
  languages,
  value,
  onChange,
  captionKey,
  disabled,
  multiline,
}: I18nLabelEditorProps) {
  const t = useTranslations('formEngine.editor');

  const update = (lang: string, text: string) => {
    const next: I18nMap = { ...value };
    if (text === '') delete next[lang];
    else next[lang] = text;
    onChange(next);
  };

  return (
    <fieldset style={styles.fieldset}>
      <legend style={styles.legend}>{t(captionKey)}</legend>
      <div style={styles.rows}>
        {languages.map((lang) => {
          const id = `fe-i18n-${captionKey}-${lang}`;
          return (
            <label key={lang} style={styles.row} htmlFor={id}>
              <span style={styles.lang}>{lang.toUpperCase()}</span>
              {multiline ? (
                <textarea
                  id={id}
                  value={value[lang] ?? ''}
                  onChange={(e) => update(lang, e.target.value)}
                  disabled={disabled}
                  rows={2}
                  style={styles.textarea}
                />
              ) : (
                <InputText
                  id={id}
                  value={value[lang] ?? ''}
                  onChange={(e) => update(lang, e.target.value)}
                  disabled={disabled}
                  style={{ flex: 1 }}
                />
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const styles: Record<string, React.CSSProperties> = {
  fieldset: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 10,
    margin: 0,
  },
  legend: {
    padding: '0 6px',
    fontSize: 11,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  rows: { display: 'flex', flexDirection: 'column', gap: 6 },
  row: { display: 'flex', alignItems: 'flex-start', gap: 8 },
  lang: {
    fontSize: 11,
    fontWeight: 600,
    color: 'var(--color-muted)',
    width: 32,
    paddingTop: 8,
    flexShrink: 0,
  },
  textarea: {
    flex: 1,
    fontFamily: 'inherit',
    fontSize: 13,
    padding: '6px 8px',
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    background: 'var(--color-bg)',
    color: 'var(--color-fg)',
    resize: 'vertical',
  },
};
