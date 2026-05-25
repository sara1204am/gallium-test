'use client';

// REQ-26: consent field. Renders an inline legal block + an acceptance
// checkbox. On submit, the service hook writes a consent-acceptance row
// (handled in submit-side wiring; this component is purely the visual + RHF
// integration).
//
// `field.ui.legalText` carries the i18n key (or literal text) of the legal
// body; `field.ui.agreementId` references the active consent agreement.

import { Controller } from 'react-hook-form';
import { Checkbox } from 'primereact/checkbox';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewBoolean } from './view-helpers';

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const legalText =
    typeof field.ui?.legalText === 'string'
      ? (field.ui.legalText as string)
      : 'By submitting this form you agree to the processing of your data.';
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={Boolean(field.defaultValue)}
      render={({ field: rhf }) => (
        <div className="form-consent" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="form-consent-text">{legalText}</div>
          <div
            className="form-consent-accept"
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <Checkbox
              inputId={`form-${field.name}`}
              name={rhf.name}
              checked={Boolean(rhf.value)}
              onChange={(e) => rhf.onChange(Boolean(e.checked))}
              onBlur={rhf.onBlur}
              disabled={disabled}
              invalid={invalid}
            />
            <label htmlFor={`form-${field.name}`} style={{ fontSize: 13 }}>
              {field.placeholder ?? 'I agree'}
            </label>
          </div>
        </div>
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewBoolean value={value} />;
}

export const Ga10FormsConsent: FieldDefinition = { component: Component, viewComponent: View };
