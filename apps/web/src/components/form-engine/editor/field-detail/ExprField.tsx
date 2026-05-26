'use client';

// Form Engine — shared expression-field row (prototype `ExprField`).
//
// Eyebrow row: LABEL (uppercase) · spacer · "{} Builder" ghost button ·
// "+ Suggest" AI button (popover).
// Input row: braces glyph · mono `InputText` · play (test) icon button.
// Hint row: muted hint text below the input.
//
// Used by ValidationTab (constraint / relevance / calculation) and by the
// LogicTab "Advanced" fallback. Each expression flavor still gets its own
// `aiKind` so the popover's help bullets + examples can match the prototype.
//
// Live unknown-`${ref}` validation reuses `unknownRefs()` from the existing
// `ExpressionInput`; we keep the same `onValidityChange` contract so the
// field detail panel's issue-badge wiring keeps working without changes.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { Toast } from 'primereact/toast';
import { unknownRefs } from '../../ui/ExpressionInput';
import {
  useAiGenerateExpression,
  useFormEngineAiEnabled,
} from '../../hooks/useFormEngine';
import { aiErrorMessage } from '../ai-errors';
import { AIDescribePopover } from './AIDescribePopover';
import type { AiFieldRef } from '@/lib/api/form-engine';

/** Which expression flavor — drives the popover's bullets / examples. */
export type ExprKind = 'constraint' | 'relevant' | 'calculation';

export interface ExprFieldProps {
  /** Eyebrow text (already translated). */
  label: string;
  value: string;
  onChange: (next: string) => void;
  /** Field keys an expression may reference. */
  knownKeys: string[];
  /** Other fields (key/label/type) for AI cross-field context. */
  otherFields: AiFieldRef[];
  /** Target field — required for the AI prompt to know what it's editing. */
  targetField: AiFieldRef;
  placeholder?: string;
  hint?: string;
  /** Which expression flavor — drives the popover's bullets / examples. */
  aiKind: ExprKind;
  disabled?: boolean;
  /** Opens the shared `ExpressionBuilder` modal. */
  onBuilder?: () => void;
  /**
   * Optional "Test" handler. Default behavior tests the expression locally
   * (parses for unknown refs) and toasts the result — but parents may pass a
   * richer modal-based test runner.
   */
  onTest?: () => void;
  /** Validity callback — true when no unknown refs. */
  onValidityChange?: (valid: boolean) => void;
}

export function ExprField({
  label,
  value,
  onChange,
  knownKeys,
  otherFields,
  targetField,
  placeholder,
  hint,
  aiKind,
  disabled,
  onBuilder,
  onTest,
  onValidityChange,
}: ExprFieldProps) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');
  const tExpr = useTranslations('formEngine.expression');
  const aiEnabled = useFormEngineAiEnabled();
  const aiMut = useAiGenerateExpression();
  const toast = useRef<Toast>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const knownSig = useMemo(() => knownKeys.join('\n'), [knownKeys]);
  const bad = useMemo(
    () => unknownRefs(value, knownSig ? knownSig.split('\n') : []),
    [value, knownSig],
  );
  const invalid = bad.length > 0;

  useEffect(() => {
    onValidityChange?.(!invalid);
  }, [invalid, onValidityChange]);

  // Popover bullet + example sets — mirror the prototype's per-kind copy.
  const helpItems = [
    tAi(`exprHelp.${aiKind}.0`),
    tAi(`exprHelp.${aiKind}.1`),
    tAi(`exprHelp.${aiKind}.2`),
  ];
  const examples = [
    tAi(`exprExamples.${aiKind}.0`),
    tAi(`exprExamples.${aiKind}.1`),
  ];

  const handleAiApply = (prompt: string) => {
    setAiError(null);
    aiMut.mutate(
      {
        description: prompt.trim(),
        expressionType: aiKind,
        targetField,
        otherFields,
      },
      {
        onSuccess: (res) => {
          onChange(res.expression);
        },
        onError: (e) => setAiError(aiErrorMessage(e, tAi)),
      },
    );
  };

  const handleLocalTest = () => {
    if (!value.trim()) {
      toast.current?.show({
        severity: 'warn',
        summary: tExpr('testEmpty'),
        life: 2400,
      });
      return;
    }
    if (invalid) {
      toast.current?.show({
        severity: 'error',
        summary: tExpr('unknownRefs', {
          count: bad.length,
          refs: bad.join(', '),
        }),
        life: 3600,
      });
      return;
    }
    toast.current?.show({
      severity: 'success',
      summary: tExpr('testOk'),
      life: 2200,
    });
  };

  const onAiDisabled = () => {
    toast.current?.show({
      severity: 'info',
      summary: t('aiDisabledToast'),
      life: 2600,
    });
  };

  return (
    <div className="fe-ed-field">
      <Toast ref={toast} position="bottom-right" />
      <div className="fe-ed-field-labelrow">
        <span className="fe-ed-field-label">{label}</span>
        <span className="fe-ed-field-label-actions">
          {onBuilder && (
            <Button
              type="button"
              text
              size="small"
              icon="pi pi-code"
              label={t('exprBuilderOpen')}
              disabled={disabled}
              onClick={onBuilder}
              className="fe-ed-exprfield-builder-btn"
            />
          )}
          <AIDescribePopover
            title={tAi(`exprTitle.${aiKind}`)}
            helpItems={helpItems}
            examples={examples}
            placeholder={tAi('exprPromptPlaceholder')}
            ctaLabel={tAi('suggestExpression')}
            aiEnabled={aiEnabled}
            onAiDisabled={onAiDisabled}
            disabled={disabled}
            loading={aiMut.isPending}
            error={aiError}
            onApply={handleAiApply}
            trigger={
              <Button
                type="button"
                text
                size="small"
                icon="pi pi-sparkles"
                label={t('aiSuggest')}
                disabled={disabled}
              />
            }
          />
        </span>
      </div>
      <div className={`fe-ed-exprfield-row${invalid ? ' is-invalid' : ''}`}>
        <i className="pi pi-code fe-ed-exprfield-glyph" aria-hidden />
        <InputText
          className="fe-ed-exprfield-input fe-ed-mono-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={label}
          aria-invalid={invalid || undefined}
          spellCheck={false}
          autoComplete="off"
        />
        <Button
          type="button"
          icon="pi pi-play"
          rounded
          text
          size="small"
          aria-label={t('exprTest')}
          title={t('exprTest')}
          disabled={disabled}
          onClick={onTest ?? handleLocalTest}
          className="fe-ed-exprfield-test-btn"
        />
      </div>
      {invalid ? (
        <p className="fe-expression-error" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden />
          {tExpr('unknownRefs', { count: bad.length, refs: bad.join(', ') })}
        </p>
      ) : (
        hint && <p className="fe-ed-field-hint">{hint}</p>
      )}
    </div>
  );
}
