'use client';

// Form Engine — Field detail · Validation tab (Claude prototype parity).
//
// Required toggle in a warm card · Constraint expression (shared `ExprField`
// — Builder + Suggest + braces glyph + Play) · Constraint message (per-language
// LangRows + an AI "Generate" popover that fills every locale at once) ·
// Relevance (skip logic) — mirrored here per the prototype, even though the
// Logic tab is the primary surface for the visual builder — and Calculation
// for `calculate` fields.
//
// The shared `ExpressionBuilder` modal is opened from each `ExprField`'s
// "Builder" button; the modal returns a compiled AND-joined expression that
// goes straight back into the field. `onExprValidity` from the parent panel
// still drives the field-row issue badge.

import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputSwitch } from 'primereact/inputswitch';
import { Toast } from 'primereact/toast';
import type { AiFieldRef } from '@/lib/api/form-engine';
import type { LeafField } from '@ga10/shared';
import { ExpressionBuilder } from '../ExpressionBuilder';
import { ExprField } from './ExprField';
import { LangRow } from './LangRow';
import { AIDescribePopover } from './AIDescribePopover';
import { applyMessageMap, messageMap } from './i18n-bridge';
import {
  useAiGenerateConstraintMessage,
  useAiTranslateText,
  useFormEngineAiEnabled,
} from '../../hooks/useFormEngine';
import { aiErrorMessage } from '../ai-errors';

export interface ValidationTabProps {
  field: LeafField;
  languages: string[];
  defaultLang?: string;
  /** Field keys an expression may reference. */
  knownKeys: string[];
  /** Other fields (key/label/type) for AI cross-field context. */
  otherFields: AiFieldRef[];
  readOnly: boolean;
  onChange: (next: LeafField) => void;
  /** Per-expression validity → the parent ANDs them to drive the issue badge. */
  onConstraintValidity: (valid: boolean) => void;
  onCalculationValidity: (valid: boolean) => void;
  /** Optional — when set, the Validation tab also reports relevance validity. */
  onRelevantValidity?: (valid: boolean) => void;
}

type BuilderState =
  | { open: true; kind: 'constraint' | 'relevant' | 'calculation' }
  | { open: false };

export function ValidationTab({
  field,
  languages,
  defaultLang,
  knownKeys,
  otherFields,
  readOnly,
  onChange,
  onConstraintValidity,
  onCalculationValidity,
  onRelevantValidity,
}: ValidationTabProps) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');
  const aiEnabled = useFormEngineAiEnabled();
  const constraintMsgMut = useAiGenerateConstraintMessage();
  const translateMut = useAiTranslateText();
  const toast = useRef<Toast>(null);
  const [msgError, setMsgError] = useState<string | null>(null);
  const [translatingLang, setTranslatingLang] = useState<string | null>(null);
  const [builder, setBuilder] = useState<BuilderState>({ open: false });

  const validators = field.validators ?? {};
  const showCalculation = field.type === 'calculate' || field.calculation != null;
  const effectiveDefaultLang = defaultLang ?? languages[0] ?? 'en';

  const targetRef: AiFieldRef = useMemo(
    () => ({ key: field.key, label: field.label || field.key, type: field.type }),
    [field.key, field.label, field.type],
  );

  const onAiDisabled = () => {
    toast.current?.show({
      severity: 'info',
      summary: t('aiDisabledToast'),
      life: 2400,
    });
  };

  const handleGenerateMessage = (_prompt: string) => {
    // Note: the AI route doesn't accept extra guidance today — the user's
    // textarea is kept for future plumbing; the constraint + field + langs
    // alone produce a quality multilingual message. The prompt drives intent
    // (it's required to trigger the CTA in the popover), but we don't forward
    // it until the route gains a `guidance` field.
    const constraint = validators.constraint;
    if (!constraint) {
      toast.current?.show({
        severity: 'warn',
        summary: tAi('needConstraint'),
        life: 2400,
      });
      return;
    }
    setMsgError(null);
    constraintMsgMut.mutate(
      { constraint, field: targetRef, languages },
      {
        onSuccess: (map) => {
          const next = applyMessageMap(field, { ...messageMap(field, languages), ...map });
          onChange(next);
        },
        onError: (e) => setMsgError(aiErrorMessage(e, tAi)),
      },
    );
  };

  const msgMap = messageMap(field, languages);

  const setMsgLang = (lang: string, next: string) => {
    onChange(applyMessageMap(field, { ...msgMap, [lang]: next }));
  };

  const handleTranslateMsg = (lang: string) => {
    if (!aiEnabled) {
      onAiDisabled();
      return;
    }
    const sourceText = msgMap[effectiveDefaultLang];
    if (!sourceText) return;
    setTranslatingLang(lang);
    translateMut.mutate(
      {
        text: sourceText,
        sourceLanguage: effectiveDefaultLang,
        targetLanguages: [lang],
      },
      {
        onSuccess: (res: Record<string, string>) => {
          const value = res[lang];
          if (typeof value === 'string') {
            onChange(applyMessageMap(field, { ...msgMap, [lang]: value }));
          }
        },
        onSettled: () => setTranslatingLang(null),
      },
    );
  };

  const openBuilder = (kind: 'constraint' | 'relevant' | 'calculation') =>
    setBuilder({ open: true, kind });
  const closeBuilder = () => setBuilder({ open: false });

  const applyFromBuilder = (expression: string) => {
    if (!builder.open) return;
    if (builder.kind === 'constraint') {
      onChange({
        ...field,
        validators: { ...validators, constraint: expression || undefined },
      });
    } else if (builder.kind === 'relevant') {
      onChange({
        ...field,
        validators: { ...validators, relevant: expression || undefined },
      });
    } else {
      onChange({ ...field, calculation: expression });
    }
  };

  const builderInitial = builder.open
    ? builder.kind === 'constraint'
      ? validators.constraint ?? ''
      : builder.kind === 'relevant'
        ? validators.relevant ?? ''
        : field.calculation ?? ''
    : '';

  return (
    <div className="fe-ed-validation">
      <Toast ref={toast} position="bottom-right" />

      <div className="fe-ed-switch-row">
        <span className="fe-ed-switch-text">
          <span className="fe-ed-switch-title">{t('requiredField')}</span>
          <span className="fe-ed-switch-hint">{t('requiredFieldHint')}</span>
        </span>
        <InputSwitch
          checked={validators.required === true}
          onChange={(e) =>
            onChange({
              ...field,
              validators: { ...validators, required: e.value },
            })
          }
          disabled={readOnly}
          aria-label={t('requiredField')}
        />
      </div>

      <ExprField
        label={t('constraintLabel')}
        value={validators.constraint ?? ''}
        onChange={(v) =>
          onChange({
            ...field,
            validators: { ...validators, constraint: v || undefined },
          })
        }
        knownKeys={knownKeys}
        otherFields={otherFields}
        targetField={targetRef}
        placeholder={t('exprPlaceholder')}
        hint={t('constraintHint')}
        aiKind="constraint"
        disabled={readOnly}
        onBuilder={() => openBuilder('constraint')}
        onValidityChange={onConstraintValidity}
      />

      <div className="fe-ed-field">
        <div className="fe-ed-field-labelrow">
          <span className="fe-ed-field-label">{t('constraintMessage')}</span>
          <span className="fe-ed-field-label-actions">
            <AIDescribePopover
              title={tAi('msgTitle')}
              helpItems={[
                tAi('msgHelp.0'),
                tAi('msgHelp.1'),
                tAi('msgHelp.2'),
              ]}
              examples={[
                tAi('msgExamples.0'),
                tAi('msgExamples.1'),
                tAi('msgExamples.2'),
              ]}
              placeholder={tAi('msgPlaceholder')}
              ctaLabel={tAi('writeMessage')}
              aiEnabled={aiEnabled}
              onAiDisabled={onAiDisabled}
              disabled={readOnly || !validators.constraint}
              loading={constraintMsgMut.isPending}
              error={msgError}
              onApply={handleGenerateMessage}
              trigger={
                <Button
                  type="button"
                  text
                  size="small"
                  icon="pi pi-sparkles"
                  label={tAi('generateMessage')}
                  disabled={readOnly || !validators.constraint}
                  title={
                    !validators.constraint ? tAi('needConstraint') : undefined
                  }
                />
              }
            />
          </span>
        </div>
        <div className="fe-ed-langrow-stack">
          {languages.map((lang) => (
            <LangRow
              key={lang}
              lang={lang}
              value={msgMap[lang] ?? ''}
              onChange={(v) => setMsgLang(lang, v)}
              placeholder={t('exprPlaceholder')}
              disabled={readOnly}
              emptyTint
              onTranslate={
                lang !== effectiveDefaultLang && aiEnabled && msgMap[effectiveDefaultLang]
                  ? () => handleTranslateMsg(lang)
                  : undefined
              }
              translating={translatingLang === lang}
            />
          ))}
        </div>
      </div>

      <ExprField
        label={t('validationRelevanceLabel')}
        value={validators.relevant ?? ''}
        onChange={(v) =>
          onChange({
            ...field,
            validators: { ...validators, relevant: v || undefined },
          })
        }
        knownKeys={knownKeys}
        otherFields={otherFields}
        targetField={targetRef}
        placeholder={t('exprPlaceholder')}
        hint={t('relevantHint')}
        aiKind="relevant"
        disabled={readOnly}
        onBuilder={() => openBuilder('relevant')}
        onValidityChange={onRelevantValidity}
      />

      {showCalculation && (
        <ExprField
          label={t('calculationLabel')}
          value={field.calculation ?? ''}
          onChange={(v) => onChange({ ...field, calculation: v })}
          knownKeys={knownKeys}
          otherFields={otherFields}
          targetField={targetRef}
          placeholder={t('exprPlaceholder')}
          hint={t('calculationHint')}
          aiKind="calculation"
          disabled={readOnly}
          onBuilder={() => openBuilder('calculation')}
          onValidityChange={onCalculationValidity}
        />
      )}

      {builder.open && (
        <ExpressionBuilder
          open
          onClose={closeBuilder}
          initial={builderInitial}
          knownKeys={knownKeys}
          kind={builder.kind}
          onApply={applyFromBuilder}
        />
      )}
    </div>
  );
}
