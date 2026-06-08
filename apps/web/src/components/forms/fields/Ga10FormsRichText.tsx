'use client';

// Authoring `editor` type → runtime `rich-text`. The proven renderer never had
// a heavyweight WYSIWYG dependency (no quill in the bundle), so this stores the
// body as plain/markdown-ish text in a generous textarea. When a real WYSIWYG
// lands it can swap in behind the same `FormField` contract — the stored value
// stays a string either way.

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
          rows={6}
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

export const Ga10FormsRichText: FieldDefinition = { component: Component, viewComponent: View };
