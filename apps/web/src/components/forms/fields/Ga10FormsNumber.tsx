'use client';

import { Controller } from 'react-hook-form';
import { InputNumber } from 'primereact/inputnumber';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as number | undefined) ?? undefined}
      render={({ field: rhf }) => (
        <InputNumber
          id={`form-${field.name}`}
          name={rhf.name}
          value={(rhf.value as number | null | undefined) ?? null}
          onValueChange={(e) => rhf.onChange(e.value ?? undefined)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          placeholder={field.placeholder}
          invalid={invalid}
          className="w-full"
          useGrouping={false}
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  if (value == null || value === '') return <ViewText value={value} />;
  const n = typeof value === 'number' ? value : Number(value);
  return <ViewText value={Number.isFinite(n) ? n.toLocaleString() : String(value)} />;
}

export const Ga10FormsNumber: FieldDefinition = { component: Component, viewComponent: View };
