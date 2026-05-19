'use client';

// Form Engine — XLSForm expression input with inline validation.
//
// FE-5 (field-detail panel). One labelled textarea for a `calculation` /
// `relevant` / `constraint` expression. Validates on every keystroke via
// the pure `expression-validator` port and shows an inline error/warning.

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import {
  validateExpression,
  type ExpressionKind,
} from './expression-validator';

interface ExpressionInputProps {
  kind: ExpressionKind;
  /** i18n key (under `formEngine.editor`) for the label. */
  labelKey: string;
  value: string;
  onChange: (next: string) => void;
  /** Field keys known to the form — used for `${ref}` existence checks. */
  knownFields: ReadonlySet<string>;
  disabled?: boolean;
  /** Show the "Suggest with AI" affordance. */
  onAiSuggest?: () => void;
  aiSuggesting?: boolean;
}

/** A validated XLSForm-expression editor row. */
export function ExpressionInput({
  kind,
  labelKey,
  value,
  onChange,
  knownFields,
  disabled,
  onAiSuggest,
  aiSuggesting,
}: ExpressionInputProps) {
  const t = useTranslations('formEngine.editor');
  const tErr = useTranslations('formEngine.editor.exprError');
  const tWarn = useTranslations('formEngine.editor.exprWarning');

  const result = useMemo(
    () => validateExpression(value, knownFields, kind),
    [value, knownFields, kind],
  );

  const id = `fe-expr-${kind}`;

  return (
    <div style={styles.root}>
      <label htmlFor={id} style={styles.label}>
        {t(labelKey)}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        rows={2}
        spellCheck={false}
        aria-invalid={!result.valid}
        aria-describedby={
          result.errorKey
            ? `${id}-error`
            : result.warningKey
              ? `${id}-warn`
              : undefined
        }
        style={{
          ...styles.textarea,
          ...(result.errorKey ? styles.textareaError : {}),
        }}
        placeholder={t('exprPlaceholder')}
      />
      {result.errorKey && (
        <p id={`${id}-error`} style={styles.error} role="alert">
          {tErr(result.errorKey, {
            field: result.unknownField ?? '',
            count: result.missingCount ?? 0,
          })}
        </p>
      )}
      {!result.errorKey && result.warningKey && (
        <p id={`${id}-warn`} style={styles.warning}>
          {tWarn(result.warningKey)}
        </p>
      )}
      {result.references.length > 0 && (
        <p style={styles.refs}>
          {t('exprReferences', { refs: result.references.join(', ') })}
        </p>
      )}
      {onAiSuggest && (
        <Button
          type="button"
          icon="pi pi-sparkles"
          label={aiSuggesting ? t('aiSuggesting') : t('aiSuggest')}
          size="small"
          text
          disabled={disabled || aiSuggesting}
          onClick={onAiSuggest}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 4 },
  label: { fontSize: 12, fontWeight: 500 },
  textarea: {
    fontFamily: 'var(--font-mono, monospace)',
    fontSize: 13,
    padding: '6px 8px',
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    background: 'var(--color-bg)',
    color: 'var(--color-fg)',
    resize: 'vertical',
  },
  textareaError: { borderColor: 'var(--color-danger)' },
  error: { margin: 0, fontSize: 11, color: 'var(--color-danger)' },
  warning: { margin: 0, fontSize: 11, color: 'var(--color-warn, #b45309)' },
  refs: { margin: 0, fontSize: 11, color: 'var(--color-muted)' },
};
