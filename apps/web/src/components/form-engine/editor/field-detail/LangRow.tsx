'use client';

// Form Engine — per-language label/message row (prototype `LangRow`).
//
// One row per project language: a small uppercase language pill, an inline
// PrimeReact `InputText` (single-line), and — when `onTranslate` is provided
// and the row is not the default language — a sparkle "translate" link button
// that asks the AI to fill the row from the default-language source.
//
// Used in two places today:
//   • Field label (BasicsTab) — keeps the prototype's `Auto-translate` UX.
//   • Constraint message (ValidationTab) — per-language failure-message editor.
//
// Stateless / fully controlled. Translation is driven from the parent so we
// can reuse `useAiTranslateText` without coupling each row to React Query.

import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { useTranslations } from 'next-intl';
import { Flag } from '@/components/Flag';

/** Languages that read right-to-left — flip the input direction for these. */
const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur']);

export interface LangRowProps {
  /** Project language code (e.g. `en`, `es`, `ar`). Rendered uppercase as a pill. */
  lang: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /**
   * When provided + the row is empty, the surface is tinted to read as "needs
   * a value" (matches prototype's `empty` flag).
   */
  emptyTint?: boolean;
  /**
   * Optional async translate handler. When provided, a small sparkle
   * "translate" link renders on the trailing edge — clicking calls it and the
   * parent updates `value` on success.
   */
  onTranslate?: () => void;
  /** True while the translate request for THIS row is in flight. */
  translating?: boolean;
}

export function LangRow({
  lang,
  value,
  onChange,
  placeholder,
  disabled,
  emptyTint,
  onTranslate,
  translating,
}: LangRowProps) {
  const t = useTranslations('formEngine.editor.langRow');
  const dir = RTL_LANGS.has(lang) ? 'rtl' : undefined;
  const tinted = emptyTint && !value;

  return (
    <div className={`fe-ed-langrow${tinted ? ' is-empty' : ''}`}>
      <span className="fe-ed-langrow-pill">
        <Flag code={lang} height={14} />
      </span>
      <InputText
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        dir={dir}
        className="fe-ed-langrow-input"
        aria-label={`${lang} ${placeholder ?? ''}`.trim()}
      />
      {onTranslate && (
        <Button
          type="button"
          text
          size="small"
          icon="pi pi-sparkles"
          label={t('translate')}
          loading={!!translating}
          disabled={disabled || translating}
          onClick={onTranslate}
          className="fe-ed-langrow-translate"
        />
      )}
    </div>
  );
}
