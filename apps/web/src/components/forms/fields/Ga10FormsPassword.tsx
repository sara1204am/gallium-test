'use client';

import { Controller } from 'react-hook-form';
import { Password } from 'primereact/password';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';

// Password input (GE-4). Masked, with a show/hide toggle; the strength meter is
// off (the policy is enforced by the field's Zod validators, not the meter).
function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <Password
          id={`form-${field.name}`}
          inputId={`form-${field.name}`}
          name={rhf.name}
          value={(rhf.value as string) ?? ''}
          onChange={(e) => rhf.onChange(e.target.value)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          placeholder={field.placeholder}
          invalid={invalid}
          feedback={false}
          toggleMask
          inputClassName="w-full"
          className="w-full"
          autoComplete="new-password"
        />
      )}
    />
  );
}

// Read-only: never reveal the value.
function View({ value }: ViewComponentProps) {
  return <span className="form-view-value">{value ? '••••••••' : '—'}</span>;
}

export const Ga10FormsPassword: FieldDefinition = { component: Component, viewComponent: View };
