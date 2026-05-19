'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsNumber({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as number | undefined) ?? undefined}
      render={({ field: rhf }) => {
        const v = rhf.value;
        const display = v === undefined || v === null || Number.isNaN(v) ? '' : String(v);
        return (
          <input
            id={`form-${field.name}`}
            type="number"
            inputMode="decimal"
            name={rhf.name}
            ref={rhf.ref}
            value={display}
            onChange={(e) => rhf.onChange(e.target.value === '' ? undefined : Number(e.target.value))}
            onBlur={rhf.onBlur}
            disabled={disabled}
            placeholder={field.placeholder}
            aria-invalid={invalid}
            style={fieldStyles.input}
          />
        );
      }}
    />
  );
}
