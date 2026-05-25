'use client';

import { Controller } from 'react-hook-form';
import { Calendar } from 'primereact/calendar';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <Calendar
          id={`form-${field.name}`}
          name={rhf.name}
          value={toDate(rhf.value)}
          onChange={(e) => {
            const d = e.value as Date | null;
            rhf.onChange(d ? d.toISOString() : '');
          }}
          onBlur={rhf.onBlur}
          disabled={disabled}
          showTime
          hourFormat="24"
          dateFormat="yy-mm-dd"
          showIcon
          invalid={invalid}
          className="w-full"
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  const d = toDate(value);
  return <ViewText value={d ? d.toLocaleString() : ''} />;
}

export const Ga10FormsDatetime: FieldDefinition = { component: Component, viewComponent: View };
