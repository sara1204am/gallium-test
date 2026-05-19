// Template: AI-augmented Form Field (auto-suggest)
// Save to: apps/web/src/components/forms/fields/{{Name}}Field.tsx

'use client';

import { Controller, type Control, type FieldErrors } from 'react-hook-form';
import { useTranslations } from 'next-intl';
import { AutoComplete } from 'primereact/autocomplete';
import { useAIAutoSuggest } from '@/hooks/useAIAutoSuggest';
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
  const { suggestions, query } = useAIAutoSuggest({
    fieldName: field.name,
    formCode: field.formCode,
  });

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={field.name}>
        {field.label ?? t(`fields.${field.name}.label`)}
        {field.required && <span className="text-red-500 ms-1">*</span>}
      </label>
      <Controller
        name={field.name}
        control={control}
        defaultValue={field.defaultValue ?? ''}
        render={({ field: rhf }) => (
          <AutoComplete
            id={field.name}
            value={rhf.value}
            onChange={(e) => rhf.onChange(e.value)}
            completeMethod={(e) => query(e.query)}
            suggestions={suggestions}
            disabled={disabled}
            aria-invalid={!!errMsg}
          />
        )}
      />
      {errMsg && <p className="text-xs text-red-600">{errMsg}</p>}
    </div>
  );
}
