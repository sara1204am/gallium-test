'use client';

// Form Engine — Reviewer field card (spec §9).
//
// The current-field editor in the guided review: an editable label input, a
// friendly reduced-type dropdown (see `field-types.ts`), a Required checkbox, the
// AI "Detected as: …" note, and the Confirm / N/A / Skip actions. Fully
// controlled & presentational — the parent (`Reviewer`) owns the schema, the
// autosave debounce, and the review-state bookkeeping. Label / type / required
// edits bubble up via `onChange*`; the three action buttons via `onConfirm` etc.

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import type { LeafField } from '@ga10/shared';
import {
  FRIENDLY_FIELD_TYPES,
  type FriendlyFieldType,
  applyFriendlyType,
  detectedTypeOf,
  toFriendlyType,
} from './field-types';

export interface ReviewerFieldCardProps {
  /** The leaf field currently under review. */
  field: LeafField;
  /** 1-based position of this field within the leaf-field list. */
  index: number;
  /** Total number of leaf fields under review. */
  total: number;
  /** The review state of THIS field (drives the active-action highlight). */
  reviewState: 'pending' | 'confirmed' | 'na' | 'skipped';
  /** Persist a label edit (literal/i18n-key string on the leaf field). */
  onChangeLabel: (label: string) => void;
  /** Persist a friendly-type change (rewrites `type` + sub-properties). */
  onChangeField: (next: LeafField) => void;
  onConfirm: () => void;
  onMarkNa: () => void;
  onSkip: () => void;
}

export function ReviewerFieldCard({
  field,
  index,
  total,
  reviewState,
  onChangeLabel,
  onChangeField,
  onConfirm,
  onMarkNa,
  onSkip,
}: ReviewerFieldCardProps) {
  const t = useTranslations('formEngine.reviewer');
  const tt = useTranslations('formEngine.reviewer.types');

  const friendly = toFriendlyType(field);
  const typeOptions = FRIENDLY_FIELD_TYPES.map((value) => ({
    value,
    label: tt(value),
  }));

  const required = field.validators?.required ?? false;
  const detected = detectedTypeOf(field);

  const labelId = 'fe-rev-label';
  const typeId = 'fe-rev-type';

  return (
    <section className="fe-rev-card" aria-label={t('cardAria')}>
      <header className="fe-rev-card-head">
        <span className="fe-rev-card-counter">
          {t('fieldNofM', { n: index, total })}
        </span>
      </header>

      <div className="fe-rev-field">
        <label className="fe-rev-field-label" htmlFor={labelId}>
          {t('fieldLabel')}
        </label>
        <InputText
          id={labelId}
          className="fe-rev-label-input"
          value={field.label ?? ''}
          onChange={(e) => onChangeLabel(e.target.value)}
          placeholder={t('fieldLabelPlaceholder')}
        />
      </div>

      <div className="fe-rev-field">
        <label className="fe-rev-field-label" htmlFor={typeId}>
          {t('fieldType')}
        </label>
        <Dropdown
          inputId={typeId}
          className="fe-rev-type-input"
          value={friendly}
          options={typeOptions}
          onChange={(e) =>
            onChangeField(applyFriendlyType(field, e.value as FriendlyFieldType))
          }
        />
      </div>

      <div className="fe-rev-field fe-rev-field-inline">
        <Checkbox
          inputId="fe-rev-required"
          checked={required}
          onChange={(e) =>
            onChangeField({
              ...field,
              validators: { ...field.validators, required: e.checked ?? false },
            })
          }
        />
        <label htmlFor="fe-rev-required" className="fe-rev-required-label">
          {t('required')}
        </label>
      </div>

      <p className="fe-rev-detected">
        {t('detectedAs')} <span className="fe-mono">{detected}</span>
      </p>

      <footer className="fe-rev-actions">
        <Button
          icon="pi pi-check"
          label={t('confirm')}
          onClick={onConfirm}
          className={reviewState === 'confirmed' ? 'p-button-success' : undefined}
        />
        <Button
          label={t('markNa')}
          outlined
          onClick={onMarkNa}
          className={reviewState === 'na' ? 'p-button-secondary' : undefined}
        />
        <Button
          label={t('skip')}
          text
          onClick={onSkip}
          className={reviewState === 'skipped' ? 'fe-rev-action-active' : undefined}
        />
      </footer>
    </section>
  );
}
