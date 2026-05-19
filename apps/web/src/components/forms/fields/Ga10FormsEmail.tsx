'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsEmail({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <input
          id={`form-${field.name}`}
          type="email"
          name={rhf.name}
          ref={rhf.ref}
          value={(rhf.value as string) ?? ''}
          onChange={(e) => rhf.onChange(e.target.value)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          autoComplete="email"
          placeholder={field.placeholder}
          aria-invalid={invalid}
          style={fieldStyles.input}
        />
      )}
    />
  );
}
