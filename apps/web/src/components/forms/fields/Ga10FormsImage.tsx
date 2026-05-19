'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsImage({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={null}
      render={({ field: rhf }) => (
        <input
          id={`form-${field.name}`}
          type="file"
          name={rhf.name}
          ref={rhf.ref}
          accept="image/*"
          onChange={(e) => rhf.onChange(e.target.files?.[0] ?? null)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          aria-invalid={invalid}
          style={fieldStyles.input}
        />
      )}
    />
  );
}
