'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsMultiselect({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const options = field.options ?? [];
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string[]) ?? []}
      render={({ field: rhf }) => {
        const selected = Array.isArray(rhf.value) ? (rhf.value as string[]) : [];
        return (
          <fieldset aria-invalid={invalid} style={fieldStyles.optionFieldset}>
            {options.map((o) => {
              const checked = selected.includes(o.value);
              return (
                <label key={o.value} style={fieldStyles.optionLabel}>
                  <input
                    type="checkbox"
                    name={`${field.name}[]`}
                    value={o.value}
                    checked={checked}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...selected, o.value]
                        : selected.filter((v) => v !== o.value);
                      rhf.onChange(next);
                    }}
                    onBlur={rhf.onBlur}
                    disabled={disabled}
                    style={fieldStyles.optionInput}
                  />
                  {o.label}
                </label>
              );
            })}
          </fieldset>
        );
      }}
    />
  );
}
