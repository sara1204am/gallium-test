'use client';

import { Controller } from 'react-hook-form';
import { FileUpload } from 'primereact/fileupload';
import type { FieldComponentProps, FieldDefinition, ViewComponentProps } from '../types';
import { ViewFile } from './view-helpers';

const DEFAULT_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.jpg,.jpeg,.png,.gif,.mp4,.mp3';

function Component({ field, control, errors, disabled }: FieldComponentProps) {
  const invalid = Boolean(errors[field.name]);
  const accept = (field.ui?.accept as string | undefined) ?? DEFAULT_ACCEPT;
  return (
    <Controller
      name={field.name}
      control={control}
      defaultValue={null}
      render={({ field: rhf }) => (
        <FileUpload
          mode="basic"
          name={rhf.name}
          accept={accept}
          auto={false}
          chooseLabel={field.placeholder ?? 'Choose file'}
          customUpload
          onSelect={(e) => rhf.onChange(e.files?.[0] ?? null)}
          onClear={() => rhf.onChange(null)}
          disabled={disabled}
          invalidFileSizeMessageSummary="File too large"
          aria-invalid={invalid}
        />
      )}
    />
  );
}

function View({ value }: ViewComponentProps) {
  return <ViewFile value={value} />;
}

export const Ga10FormsFile: FieldDefinition = { component: Component, viewComponent: View };
