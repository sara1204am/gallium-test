'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsSelect({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const options = field.options ?? [];
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <select
          id={`form-${field.name}`}
          name={rhf.name}
          ref={rhf.ref}
          value={(rhf.value as string) ?? ''}
          onChange={(e) => rhf.onChange(e.target.value)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          aria-invalid={invalid}
          style={fieldStyles.input}
        >
          <option value="">— select —</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      )}
    />
  );
}
