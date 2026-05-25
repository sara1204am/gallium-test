'use client';

// Authoring `hidden` type → runtime `hidden`. The value is kept in form state
// (so it submits and can be referenced by calc/visibility expressions) but the
// field renders no visible UI. A `Controller` keeps the value registered with
// RHF; the wrapping FieldRow suppresses the label/help/error chrome for this
// type so nothing shows on screen.

import { Controller } from 'react-hook-form';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewText } from './view-helpers';

function Component({ field, control }: FieldComponentProps) {
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={(field.defaultValue as unknown) ?? ''}
      render={({ field: rhf }) => (
        <input type="hidden" name={rhf.name} value={String(rhf.value ?? '')} readOnly />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewText value={value} />;
}

export const Ga10FormsHidden: FieldDefinition = { component: Component, viewComponent: View };
