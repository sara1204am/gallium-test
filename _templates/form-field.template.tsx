// Template: Form Field component (Ga10Forms)
// Save to: apps/web/src/components/forms/fields/{{Name}}Field.tsx

'use client';

import { Controller, type Control, type FieldErrors } from 'react-hook-form';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext'; // replace with appropriate PrimeReact component
import type { FormField } from '@ga10/shared/types/forms';

interface Props {
  field: FormField;
  control: Control<Record<string, unknown>>;
  errors: FieldErrors;
  disabled?: boolean;
}

export function {{Name}}Field({ field, control, errors, disabled }: Props) {
  const t = useTranslations('forms');
  const errMsg = errors[field.name]?.message as string | undefined;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={field.name} className="text-sm font-medium">
        {field.label ?? t(`fields.${field.name}.label`)}
        {field.required && <span className="text-red-500 ms-1">*</span>}
      </label>
      <Controller
        name={field.name}
        control={control}
        defaultValue={field.defaultValue ?? ''}
        render={({ field: rhf }) => (
          <InputText
            id={field.name}
            {...rhf}
            value={(rhf.value as string) ?? ''}
            disabled={disabled}
            aria-invalid={!!errMsg}
            pt={{ root: { className: 'w-full' } }}
          />
        )}
      />
      {errMsg && <p className="text-xs text-red-600">{errMsg}</p>}
      {field.help && <p className="text-xs text-gray-500">{field.help}</p>}
    </div>
  );
}
