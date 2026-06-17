'use client';

import { Controller } from 'react-hook-form';
import { InputMask } from 'primereact/inputmask';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

// Masked text field (zn45 `masked-text`). `ui.mask` is a PrimeReact mask
// (e.g. "(999) 999-9999", "99/99/9999"). Stores the masked string.
interface MaskUi {
  mask?: string;
  slotChar?: string;
}

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const ui = (field.ui ?? {}) as MaskUi;
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as string) ?? ''}
      render={({ field: rhf }) => (
        <InputMask
          id={`form-${field.name}`}
          name={rhf.name}
          value={(rhf.value as string) ?? ''}
          mask={ui.mask ?? '999-999-9999'}
          slotChar={ui.slotChar ?? '_'}
          onChange={(e) => rhf.onChange(e.value ?? '')}
          onBlur={rhf.onBlur}
          disabled={disabled}
          invalid={invalid}
          placeholder={field.placeholder}
          className="w-full"
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewText value={value} />;
}

export const Ga10FormsMaskedText: FieldDefinition = { component: Component, viewComponent: View };
