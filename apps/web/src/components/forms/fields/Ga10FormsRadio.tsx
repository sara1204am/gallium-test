'use client';

import { Controller } from 'react-hook-form';
import { RadioButton } from 'primereact/radiobutton';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewOption } from './view-helpers';

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const options = field.options ?? [];
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => {
        const selected = (rhf.value as string) ?? '';
        return (
          <div
            role="radiogroup"
            aria-invalid={invalid}
            className="flex flex-column gap-2"
          >
            {options.map((o) => (
              <div key={o.value} className="flex align-items-center gap-2">
                <RadioButton
                  inputId={`form-${field.name}-${o.value}`}
                  name={field.name}
                  value={o.value}
                  checked={selected === o.value}
                  onChange={() => rhf.onChange(o.value)}
                  onBlur={rhf.onBlur}
                  disabled={disabled}
                  invalid={invalid}
                />
                <label htmlFor={`form-${field.name}-${o.value}`}>{o.label}</label>
              </div>
            ))}
          </div>
        );
      }}
    />
  );
}

function View({ field, value, catalogs }: ViewComponentProps) {
  return <ViewOption field={field} value={value} catalogs={catalogs} />;
}

export const Ga10FormsRadio: FieldDefinition = { component: Component, viewComponent: View };
