'use client';

// Form Engine — I18nLabelEditor (spec §6.3 / §11).
//
// One input box per project language for editing an `I18nMap` (label/title/
// message). Each row is captioned with the language code (`EN`, `FR`, …). Two
// variants: single-line (`InputText`, the default) and `multiline`
// (`InputTextarea`, for constraint messages / section text).
//
// Controlled & presentational: takes the current `I18nMap`, the language list
// (never hardcode it — pass `useProjectOverview().data.project.languages`), and
// an `onChange` that receives the next full map. Languages are rendered in the
// order given. RTL languages flip the input direction.

import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import type { I18nMap } from '@ga10/shared';

/** Languages that read right-to-left — flip input direction for these. */
const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur']);

export interface I18nLabelEditorProps {
  /** Current per-language values. Missing languages render as empty inputs. */
  value: I18nMap;
  /** Language codes to show, in display order (e.g. project languages). */
  languages: string[];
  /** Called with the next full map whenever any language input changes. */
  onChange: (next: I18nMap) => void;
  /** Render textareas instead of single-line inputs. */
  multiline?: boolean;
  /** Rows for the multiline variant. */
  rows?: number;
  /** Per-input placeholder. */
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function I18nLabelEditor({
  value,
  languages,
  onChange,
  multiline = false,
  rows = 3,
  placeholder,
  disabled,
  className,
}: I18nLabelEditorProps) {
  const t = useTranslations('formEngine.i18nEditor');

  const setLang = (lang: string, next: string) => {
    onChange({ ...value, [lang]: next });
  };

  return (
    <fieldset
      className={['fe-i18n-editor', className].filter(Boolean).join(' ')}
      aria-label={t('ariaLabel')}
    >
      {languages.map((lang) => {
        const dir = RTL_LANGS.has(lang) ? 'rtl' : undefined;
        const fieldId = `fe-i18n-${lang}`;
        return (
          <div
            key={lang}
            className={`fe-i18n-editor-row${multiline ? ' is-multiline' : ''}`}
          >
            <label className="fe-i18n-lang-code" htmlFor={fieldId}>
              {lang}
            </label>
            {multiline ? (
              <InputTextarea
                id={fieldId}
                className="fe-i18n-input"
                value={value[lang] ?? ''}
                onChange={(e) => setLang(lang, e.target.value)}
                rows={rows}
                placeholder={placeholder}
                disabled={disabled}
                dir={dir}
                autoResize
              />
            ) : (
              <InputText
                id={fieldId}
                className="fe-i18n-input"
                value={value[lang] ?? ''}
                onChange={(e) => setLang(lang, e.target.value)}
                placeholder={placeholder}
                disabled={disabled}
                dir={dir}
              />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
