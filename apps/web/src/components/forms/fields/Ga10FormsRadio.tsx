'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsRadio({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const options = field.options ?? [];
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => {
        const selected = (rhf.value as string) ?? '';
        return (
          <div role="radiogroup" aria-invalid={invalid} style={fieldStyles.optionGroup}>
            {options.map((o) => (
              <label key={o.value} style={fieldStyles.optionLabel}>
                <input
                  type="radio"
                  name={field.name}
                  value={o.value}
                  checked={selected === o.value}
                  onChange={() => rhf.onChange(o.value)}
                  onBlur={rhf.onBlur}
                  disabled={disabled}
                  style={fieldStyles.optionInput}
                />
                {o.label}
              </label>
            ))}
          </div>
        );
      }}
    />
  );
}
