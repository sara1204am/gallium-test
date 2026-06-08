'use client';

import { Controller } from 'react-hook-form';
import { InputTextarea } from 'primereact/inputtextarea';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewMultiline } from './view-helpers';

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <InputTextarea
          id={`form-${field.name}`}
          name={rhf.name}
          value={(rhf.value as string) ?? ''}
          onChange={(e) => rhf.onChange(e.target.value)}
          onBlur={rhf.onBlur}
          disabled={disabled}
          placeholder={field.placeholder}
          rows={4}
          autoResize
          invalid={invalid}
          className="w-full"
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewMultiline value={value} />;
}

export const Ga10FormsTextarea: FieldDefinition = { component: Component, viewComponent: View };
