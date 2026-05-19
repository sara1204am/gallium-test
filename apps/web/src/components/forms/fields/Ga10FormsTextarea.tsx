'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsTextarea({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <textarea
          id={`form-${field.name}`}
          name={rhf.name}
          ref={rhf.ref}
          value={(rhf.value as string) ?? ''}
          onChange={(e) => rhf.onChange(e.target.value)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          placeholder={field.placeholder}
          rows={4}
          aria-invalid={invalid}
          style={fieldStyles.input}
        />
      )}
    />
  );
}
