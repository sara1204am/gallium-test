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
    return (
      <h3 style={styles.section}>{field.label ?? ''}</h3>
    );
  }

  const entry = fieldRegistry.get(field.type);
  const Component = entry?.component;
  const errMsg = errors[field.name]?.message as string | undefined;
  const canSuggest = enableAiSuggest && (field.type === 'text' || field.type === 'textarea');

  // REQ-8: piping. Subscribe to all values only when the label/help actually
  // contain a `{{field.X}}` token — avoids re-rendering every field on every
  // keystroke for forms without piping.
  const labelHasPipe = hasPiping(field.label);
  const helpHasPipe = hasPiping(field.help);
  const allValues = useWatch({ control, disabled: !labelHasPipe && !helpHasPipe }) as
    | Record<string, unknown>
    | undefined;
  const resolvedLabel = labelHasPipe
    ? resolvePiping(field.label, allValues ?? {})
    : field.label ?? field.name;
  const resolvedHelp = helpHasPipe ? resolvePiping(field.help, allValues ?? {}) : field.help;

  return (
    <div style={styles.field}>
      <div style={styles.labelRow}>
        <label htmlFor={`form-${field.name}`} style={styles.label}>
          {resolvedLabel}
          {field.required ? ' *' : ''}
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
        <span style={styles.unsupported}>
          (field type &quot;{field.type}&quot; not supported in Tier 1)
        </span>
      )}
      {resolvedHelp && <span style={styles.help}>{resolvedHelp}</span>}
      {errMsg && <span style={styles.error}>{errMsg}</span>}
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

const styles: Record<string, React.CSSProperties> = {
  section: {
    margin: '8px 0 0',
    paddingBottom: 4,
    fontSize: 15,
    fontWeight: 600,
    color: 'var(--color-fg)',
    borderBottom: '1px solid var(--color-border)',
  },
  field: { display: 'flex', flexDirection: 'column', gap: 4 },
  labelRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  label: { fontSize: 14, fontWeight: 500, color: 'var(--color-fg)' },
  help: { fontSize: 12, color: 'var(--color-muted)' },
  error: { fontSize: 12, color: 'var(--color-danger)' },
  unsupported: { fontSize: 13, color: 'var(--color-muted)' },
};
