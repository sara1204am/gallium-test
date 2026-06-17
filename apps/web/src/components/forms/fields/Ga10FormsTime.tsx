'use client';

import { Controller } from 'react-hook-form';
import { Calendar } from 'primereact/calendar';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

// Time-only field (zn45 `timepicker`). Stored as a `HH:mm` (24h) string so the
// value is JSON-stable; the PrimeReact Calendar works in `Date`, so we convert
// at the boundary.
function toDate(v: unknown): Date | null {
  if (typeof v !== 'string' || !/^\d{2}:\d{2}$/.test(v)) return null;
  const [h, m] = v.split(':').map(Number);
  return new Date(2000, 0, 1, h, m, 0, 0);
}
function toStr(d: Date | null | undefined): string {
  if (!d) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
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
          inputId={`form-${field.name}`}
          name={rhf.name}
          value={toDate(rhf.value)}
          timeOnly
          hourFormat="24"
          onChange={(e) => rhf.onChange(toStr(e.value as Date | null))}
          onBlur={rhf.onBlur}
          disabled={disabled}
          invalid={invalid}
          placeholder={field.placeholder ?? 'HH:mm'}
          className="w-full"
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewText value={value} />;
}

export const Ga10FormsTime: FieldDefinition = { component: Component, viewComponent: View };
