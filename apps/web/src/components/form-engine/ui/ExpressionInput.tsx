'use client';

// Form Engine — ExpressionInput (spec §6.4 / §11).
//
// XLSForm-style expression field (`${ref}` syntax) for constraints, relevance
// (skip logic) and calculations. Every `${ref}` token is validated live against
// a provided set of known field keys; any unknown reference flags the input
// invalid and surfaces the offending key(s). A right-side slot exposes space for
// an AI "Suggest with AI" button — the AI wiring lands in Phase 8, so this
// component only renders whatever node the caller passes as `aiSlot`.
//
// Controlled & presentational. The parent decides what "invalid" means for
// persistence; this component reports validity via `onValidityChange` so a list
// row can raise the red issue badge (spec §6.3).

import { useEffect, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import type { ReactNode } from 'react';

/** Matches `${some.key}` tokens; the captured group is the referenced key. */
const REF_RE = /\$\{\s*([^}]+?)\s*\}/g;

/** Extract every `${ref}` key from an expression (deduplicated, in order). */
export function extractRefs(expression: string): string[] {
  const refs: string[] = [];
  for (const match of expression.matchAll(REF_RE)) {
    const key = match[1];
    if (key && !refs.includes(key)) refs.push(key);
  }
  return refs;
}

/** Refs in `expression` that are NOT present in `knownKeys`. */
export function unknownRefs(
  expression: string,
  knownKeys: Iterable<string>,
): string[] {
  const known = knownKeys instanceof Set ? knownKeys : new Set(knownKeys);
  return extractRefs(expression).filter((ref) => !known.has(ref));
}

export interface ExpressionInputProps {
  value: string;
  onChange: (next: string) => void;
  /** Field keys an expression is allowed to reference. */
  knownKeys: Iterable<string>;
  /** Placeholder, e.g. `${age} >= 18`. */
  placeholder?: string;
  /** Right-side AI button slot (wiring deferred to Phase 8). */
  aiSlot?: ReactNode;
  /** Notified whenever validity flips, so a parent row can flag an issue. */
  onValidityChange?: (valid: boolean) => void;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}

export function ExpressionInput({
  value,
  onChange,
  knownKeys,
  placeholder,
  aiSlot,
  onValidityChange,
  disabled,
  className,
  'aria-label': ariaLabel,
}: ExpressionInputProps) {
  const t = useTranslations('formEngine.expression');

  // Newline-joined signature for the known-key set so validation doesn't re-run
  // every render when the caller passes a fresh array each time. The
  // unknown-refs list recomputes only when the expression or the key set
  // actually changes. (Newline can't appear in a field key, so it is a safe
  // delimiter for splitting the signature back into keys.)
  const knownSig = Array.from(knownKeys).join('\n');
  const bad = useMemo(
    () => unknownRefs(value, knownSig ? knownSig.split('\n') : []),
    [value, knownSig],
  );
  const invalid = bad.length > 0;

  useEffect(() => {
    onValidityChange?.(!invalid);
  }, [invalid, onValidityChange]);

  return (
    <div className={['fe-expression', className].filter(Boolean).join(' ')}>
      <div className="fe-expression-row">
        <InputText
          className={`fe-expression-field${invalid ? ' p-invalid' : ''}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          spellCheck={false}
          autoComplete="off"
        />
        {aiSlot != null && <div className="fe-expression-ai-slot">{aiSlot}</div>}
      </div>
      {invalid && (
        <p className="fe-expression-error" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden />
          {t('unknownRefs', {
            count: bad.length,
            refs: bad.join(', '),
          })}
        </p>
      )}
    </div>
  );
}
