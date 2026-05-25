'use client';

import type { FormField } from '@ga10/shared';
import { useWatch, type Control, type FieldErrors, type UseFormSetValue } from 'react-hook-form';
import type { FormValues } from './types';
import { fieldRegistry } from './registry';
import { SuggestButton } from './SuggestButton';
import { hasPiping, resolvePiping } from './piping';

interface Props {
  field: FormField;
  control: Control<FormValues>;
  errors: FieldErrors<FormValues>;
  setValue: UseFormSetValue<FormValues>;
  disabled?: boolean;
  enableAiSuggest?: boolean;
}

export function FieldRow({ field, control, errors, setValue, disabled, enableAiSuggest }: Props) {
  // Display-only section heading — no input, no validation.
  if (field.type === 'section') {
    return <h3 className="form-section">{field.label ?? ''}</h3>;
  }

  const entry = fieldRegistry.get(field.type);
  const Component = entry?.component;

  // `hidden` keeps its value in form state but renders no chrome at all.
  if (field.type === 'hidden') {
    return Component ? (
      <Component field={field} control={control} errors={errors} disabled={disabled} />
    ) : null;
  }

  // `message` is a self-contained display block — its body lives in the field,
  // so we skip the label/help/error wrapper.
  const isMessage = field.type === 'message';

  const errMsg = errors[field.name]?.message as string | undefined;
  const canSuggest = enableAiSuggest && (field.type === 'text' || field.type === 'textarea');

  // REQ-8: piping. Subscribe to all values only when the label/help actually
  // contain a `{{field.X}}` token — avoids re-rendering every field on every
  // keystroke for forms without piping.
  const labelHasPipe = hasPiping(field.label);
  const helpHasPipe = hasPiping(field.help);
  const allValues = useWatch({
    control,
    disabled: !labelHasPipe && !helpHasPipe,
  }) as Record<string, unknown> | undefined;
  const resolvedLabel = labelHasPipe
    ? resolvePiping(field.label, allValues ?? {})
    : (field.label ?? field.name);
  const resolvedHelp = helpHasPipe ? resolvePiping(field.help, allValues ?? {}) : field.help;

  if (isMessage) {
    return Component ? (
      <Component field={field} control={control} errors={errors} disabled={disabled} />
    ) : null;
  }

  return (
    <div className="form-field">
      <div className="form-field-label-row">
        <label htmlFor={`form-${field.name}`} className="form-field-label">
          {resolvedLabel}
          {field.required ? <span className="form-field-required">*</span> : null}
        </label>
        {canSuggest && (
          <SuggestRowSlot
            field={field}
            control={control}
            onAccept={(v) => setValue(field.name, v, { shouldValidate: true, shouldDirty: true })}
          />
        )}
      </div>
      {Component ? (
        <Component field={field} control={control} errors={errors} disabled={disabled} />
      ) : (
        <span className="form-field-unsupported">
          (field type &quot;{field.type}&quot; not supported)
        </span>
      )}
      {resolvedHelp && <span className="form-field-help">{resolvedHelp}</span>}
      {errMsg && (
        <span className="form-field-error">
          <i className="pi pi-exclamation-circle" aria-hidden />
          {errMsg}
        </span>
      )}
    </div>
  );
}

function SuggestRowSlot({
  field,
  control,
  onAccept,
}: {
  field: FormField;
  control: Control<FormValues>;
  onAccept: (v: string) => void;
}) {
  const allValues = useWatch({ control }) as Record<string, unknown>;
  const currentValue = allValues?.[field.name];
  return (
    <SuggestButton
      field={field}
      currentValue={currentValue}
      allValues={allValues ?? {}}
      onAccept={onAccept}
    />
  );
}
