'use client';

// Form Engine — Field detail · Validation tab (spec §6.4).
//
// Required switch · Constraint expression (ExpressionInput + AI slot, Phase 8) ·
// Constraint message (I18nLabelEditor multiline + AI, Phase 8) · Relevance /
// skip-logic (ExpressionInput + AI, Phase 8) · Calculation (calculate fields).
//
// Expressions validate live against the known field keys; invalidity bubbles up
// through `onExprValidity` so the field's list row raises the red issue badge.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputSwitch } from 'primereact/inputswitch';
import type { AiFieldRef } from '@/lib/api/form-engine';
import type { LeafField } from '@ga10/shared';
import { ExpressionInput } from '../../ui/ExpressionInput';
import { I18nLabelEditor } from '../../ui/I18nLabelEditor';
import { applyMessageMap, messageMap } from './i18n-bridge';
import { AiExpressionButton } from './AiExpressionButton';
import {
  useAiGenerateConstraintMessage,
  useFormEngineAiEnabled,
} from '../../hooks/useFormEngine';
import { aiErrorMessage } from '../ai-errors';

export interface ValidationTabProps {
  field: LeafField;
  languages: string[];
  /** Field keys an expression may reference. */
  knownKeys: string[];
  /** Other fields (key/label/type) for AI cross-field context. */
  otherFields: AiFieldRef[];
  readOnly: boolean;
  onChange: (next: LeafField) => void;
  /** Per-expression validity → the parent ANDs them to drive the issue badge. */
  onConstraintValidity: (valid: boolean) => void;
  onRelevantValidity: (valid: boolean) => void;
  onCalculationValidity: (valid: boolean) => void;
}

export function ValidationTab({
  field,
  languages,
  knownKeys,
  otherFields,
  readOnly,
  onChange,
  onConstraintValidity,
  onRelevantValidity,
  onCalculationValidity,
}: ValidationTabProps) {
  const t = useTranslations('formEngine.editor');
  const tAi = useTranslations('formEngine.editor.ai');
  const aiEnabled = useFormEngineAiEnabled();
  const constraintMsgMut = useAiGenerateConstraintMessage();
  const [msgError, setMsgError] = useState<string | null>(null);

  const validators = field.validators ?? {};
  const showCalculation = field.type === 'calculate' || field.calculation != null;

  const targetRef: AiFieldRef = useMemo(
    () => ({ key: field.key, label: field.label || field.key, type: field.type }),
    [field.key, field.label, field.type],
  );

  const expressionButton = (
    type: 'constraint' | 'relevant' | 'calculation',
    onApply: (expr: string) => void,
  ) =>
    aiEnabled ? (
      <AiExpressionButton
        expressionType={type}
        targetField={targetRef}
        otherFields={otherFields}
        disabled={readOnly}
        onApply={onApply}
      />
    ) : undefined;

  const handleGenerateMessage = () => {
    const constraint = validators.constraint;
    if (!constraint) return;
    setMsgError(null);
    constraintMsgMut.mutate(
      { constraint, field: targetRef, languages },
      {
        onSuccess: (map) => {
          // Merge the generated per-language messages into the field's
          // constraintMessage map (existing values are overwritten).
          const next = applyMessageMap(field, { ...messageMap(field, languages), ...map });
          onChange(next);
        },
        onError: (e) => setMsgError(aiErrorMessage(e, tAi)),
      },
    );
  };

  return (
    <div>
      <div className="fe-ed-switch-row">
        <span className="fe-ed-switch-text">
          <span className="fe-ed-switch-title">{t('requiredField')}</span>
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

      <div className="fe-ed-field">
        <span className="fe-ed-field-label">{t('constraintLabel')}</span>
        <ExpressionInput
          value={validators.constraint ?? ''}
          onChange={(v) =>
            onChange({
              ...field,
              validators: { ...validators, constraint: v || undefined },
            })
          }
          knownKeys={knownKeys}
          placeholder={t('exprPlaceholder')}
          disabled={readOnly}
          aiSlot={expressionButton('constraint', (expr) =>
            onChange({
              ...field,
              validators: { ...validators, constraint: expr || undefined },
            }),
          )}
          aria-label={t('constraintLabel')}
          onValidityChange={onConstraintValidity}
        />
      </div>

      <div className="fe-ed-field">
        <span className="fe-ed-field-label">{t('constraintMessage')}</span>
        <I18nLabelEditor
          value={messageMap(field, languages)}
          languages={languages}
          onChange={(map) => onChange(applyMessageMap(field, map))}
          multiline
          rows={2}
          disabled={readOnly}
        />
        {aiEnabled && (
          <div style={{ marginTop: 6 }}>
            <Button
              type="button"
              icon="pi pi-sparkles"
              size="small"
              text
              label={t('ai.generateMessage')}
              loading={constraintMsgMut.isPending}
              disabled={readOnly || !validators.constraint}
              title={!validators.constraint ? tAi('needConstraint') : undefined}
              onClick={handleGenerateMessage}
            />
            {msgError && (
              <span className="fe-expression-error" role="alert" style={{ marginLeft: 8 }}>
                {msgError}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="fe-ed-field">
        <span className="fe-ed-field-label">{t('relevantLabel')}</span>
        <ExpressionInput
          value={validators.relevant ?? ''}
          onChange={(v) =>
            onChange({
              ...field,
              validators: { ...validators, relevant: v || undefined },
            })
          }
          knownKeys={knownKeys}
          placeholder={t('exprPlaceholder')}
          disabled={readOnly}
          aiSlot={expressionButton('relevant', (expr) =>
            onChange({
              ...field,
              validators: { ...validators, relevant: expr || undefined },
            }),
          )}
          aria-label={t('relevantLabel')}
          onValidityChange={onRelevantValidity}
        />
      </div>

      {showCalculation && (
        <div className="fe-ed-field">
          <span className="fe-ed-field-label">{t('calculationLabel')}</span>
          <ExpressionInput
            value={field.calculation ?? ''}
            onChange={(v) => onChange({ ...field, calculation: v })}
            knownKeys={knownKeys}
            placeholder={t('exprPlaceholder')}
            disabled={readOnly}
            aiSlot={expressionButton('calculation', (expr) =>
              onChange({ ...field, calculation: expr }),
            )}
            aria-label={t('calculationLabel')}
            onValidityChange={onCalculationValidity}
          />
        </div>
      )}
    </div>
  );
}
