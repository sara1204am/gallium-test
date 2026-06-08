'use client';

// Authoring `calculate` type → runtime `calculate`. A read-only display of a
// value computed by a calc block (`useFormBlocks` writes the result into RHF
// state under `field.name`). The control is non-interactive: it mirrors the
// current computed value so the filler can see the derived result inline.

import { Controller } from 'react-hook-form';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

function display(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'number') return value.toLocaleString();
  return String(value);
}

function Component({ field, control }: FieldComponentProps) {
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as unknown) ?? ''}
      render={({ field: rhf }) => (
        <output id={`form-${field.name}`} className="form-computed">
          <i className="pi pi-calculator" aria-hidden />
          <span>{display(rhf.value)}</span>
        </output>
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewText value={value} />;
}

export const Ga10FormsCalculate: FieldDefinition = { component: Component, viewComponent: View };
