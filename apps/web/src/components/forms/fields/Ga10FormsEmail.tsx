'use client';

import { Controller } from 'react-hook-form';
import { InputText } from 'primereact/inputtext';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <InputText
          id={`form-${field.name}`}
          type="email"
          name={rhf.name}
          value={(rhf.value as string) ?? ''}
          onChange={(e) => rhf.onChange(e.target.value)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          autoComplete="email"
          placeholder={field.placeholder}
          invalid={invalid}
          className="w-full"
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  if (!value) return <ViewText value={value} />;
  const s = String(value);
  return (
    <a className="form-view-text form-view-email" href={`mailto:${s}`}>
      {s}
    </a>
  );
}

export const Ga10FormsEmail: FieldDefinition = { component: Component, viewComponent: View };
