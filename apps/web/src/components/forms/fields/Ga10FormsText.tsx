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
          name={rhf.name}
          value={(rhf.value as string) ?? ''}
          onChange={(e) => rhf.onChange(e.target.value)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          placeholder={field.placeholder}
          invalid={invalid}
          className="w-full"
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewText value={value} />;
}

export const Ga10FormsText: FieldDefinition = { component: Component, viewComponent: View };
