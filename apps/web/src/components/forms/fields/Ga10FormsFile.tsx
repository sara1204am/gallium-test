'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

const DEFAULT_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.jpg,.jpeg,.png,.gif,.mp4,.mp3';

export function Ga10FormsFile({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const accept = (field.ui?.accept as string | undefined) ?? DEFAULT_ACCEPT;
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
          accept={accept}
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
