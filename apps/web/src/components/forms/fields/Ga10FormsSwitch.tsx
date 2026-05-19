'use client';

import { Controller } from 'react-hook-form';
import type { FieldComponentProps } from '../types';
import { fieldStyles } from '../field-styles';

export function Ga10FormsSwitch({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={Boolean(field.defaultValue)}
      render={({ field: rhf }) => {
        const on = Boolean(rhf.value);
        return (
          <label style={fieldStyles.switchWrap}>
            <input
              id={`form-${field.name}`}
              type="checkbox"
              role="switch"
              name={rhf.name}
              ref={rhf.ref}
              checked={on}
              onChange={(e) => rhf.onChange(e.target.checked)}
              onBlur={rhf.onBlur}
              disabled={disabled}
              aria-invalid={invalid}
              aria-checked={on}
              style={fieldStyles.switchInput}
            />
            <span style={{ ...fieldStyles.switchTrack, ...(on ? fieldStyles.switchTrackOn : {}) }}>
              <span style={{ ...fieldStyles.switchThumb, ...(on ? fieldStyles.switchThumbOn : {}) }} />
            </span>
          </label>
        );
      }}
    />
  );
}
