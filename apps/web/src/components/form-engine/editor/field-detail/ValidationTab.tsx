'use client';

// Form Engine — Field detail · Validation tab (spec §6.4).
//
// Required switch · Constraint expression (ExpressionInput + AI slot, Phase 8) ·
// Constraint message (I18nLabelEditor multiline + AI, Phase 8) · Relevance /
// skip-logic (ExpressionInput + AI, Phase 8) · Calculation (calculate fields).
//
// Expressions validate live against the known field keys; invalidity bubbles up
// through `onExprValidity` so the field's list row raises the red issue badge.

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputSwitch } from 'primereact/inputswitch';
import type { LeafField } from '@ga10/shared';
import { ExpressionInput } from '../../ui/ExpressionInput';
import { I18nLabelEditor } from '../../ui/I18nLabelEditor';
import { applyMessageMap, messageMap } from './i18n-bridge';

export interface ValidationTabProps {
  field: LeafField;
  languages: string[];
  /** Field keys an expression may reference. */
  knownKeys: string[];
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
  readOnly,
  onChange,
  onConstraintValidity,
  onRelevantValidity,
  onCalculationValidity,
}: ValidationTabProps) {
  const t = useTranslations('formEngine.editor');

  const validators = field.validators ?? {};
  const showCalculation = field.type === 'calculate' || field.calculation != null;

  // AI seam (Phase 8): renders the button but the action is disabled.
  const aiSuggestButton = (
    <Button
      type="button"
      icon="pi pi-sparkles"
      size="small"
      text
      label={t('aiSuggest')}
      disabled
      title={t('aiSuggest')}
      // TODO(form-redesign Phase 8): AI — suggest expression.
    />
  );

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
          aiSlot={aiSuggestButton}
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
        <div style={{ marginTop: 6 }}>
          <Button
            type="button"
            icon="pi pi-sparkles"
            size="small"
            text
            label={t('ai.generateMessage')}
            disabled
            // TODO(form-redesign Phase 8): AI — generate constraint message.
          />
        </div>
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
          aiSlot={aiSuggestButton}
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
            aiSlot={aiSuggestButton}
            aria-label={t('calculationLabel')}
            onValidityChange={onCalculationValidity}
          />
        </div>
      )}
    </div>
  );
}
