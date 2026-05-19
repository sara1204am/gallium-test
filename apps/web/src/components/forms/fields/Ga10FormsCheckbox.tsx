'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsCheckbox({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={Boolean(field.defaultValue)}
      render={({ field: rhf }) => (
        <input
          id={`form-${field.name}`}
          type="checkbox"
          name={rhf.name}
          ref={rhf.ref}
          checked={Boolean(rhf.value)}
          onChange={(e) => rhf.onChange(e.target.checked)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          aria-invalid={invalid}
          style={fieldStyles.singleCheckbox}
        />
      )}
    />
  );
}
