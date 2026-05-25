'use client';

import { Controller } from 'react-hook-form';
import { FileUpload } from 'primereact/fileupload';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewImage } from './view-helpers';

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={null}
      render={({ field: rhf }) => (
        <FileUpload
          mode="basic"
          name={rhf.name}
          accept="image/*"
          auto={false}
          chooseLabel={field.placeholder ?? 'Choose image'}
          customUpload
          onSelect={(e) => rhf.onChange(e.files?.[0] ?? null)}
          onClear={() => rhf.onChange(null)}
          disabled={disabled}
          aria-invalid={invalid}
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewImage value={value} />;
}

export const Ga10FormsImage: FieldDefinition = { component: Component, viewComponent: View };
