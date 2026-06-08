'use client';

import { Controller } from 'react-hook-form';
import { Checkbox } from 'primereact/checkbox';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewBoolean } from './view-helpers';

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={Boolean(field.defaultValue)}
      render={({ field: rhf }) => (
        <Checkbox
          inputId={`form-${field.name}`}
          name={rhf.name}
          checked={Boolean(rhf.value)}
          onChange={(e) => rhf.onChange(Boolean(e.checked))}
          onBlur={rhf.onBlur}
          disabled={disabled}
          invalid={invalid}
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewBoolean value={value} />;
}

export const Ga10FormsCheckbox: FieldDefinition = { component: Component, viewComponent: View };
