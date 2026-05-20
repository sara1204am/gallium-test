'use client';

import { useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { Message } from 'primereact/message';
import { buildResponseSchema, type FieldBlocks, type FormField } from '@ga10/shared';
import { FieldRow } from './FieldRow';
import { useFormBlocks } from './useFormBlocks';
import { useFormAutosave } from '@/hooks/useFormAutosave';
import type { FormValues } from './types';

interface Props {
  fields: FormField[];
  initialValues?: FormValues;
  onSubmit: (values: FormValues) => Promise<void> | void;
  submitting?: boolean;
  submitLabel?: string;
  /** When true, render the "Suggest" button on text/textarea fields. */
  enableAiSuggest?: boolean;
  /** Form Builder v3a block config keyed by field name. */
  fieldConfigs?: Record<string, FieldBlocks>;
  /** Set to false to short-circuit all v3a block evaluation (FORMS_DYNAMIC_DISABLED). */
  dynamicEnabled?: boolean;
  /**
   * Unique key for IndexedDB draft persistence. When provided, the form
   * auto-saves every 30 s and offers to restore the draft on page reopen.
   */
  formKey?: string;
  /** When true, render a subtle "Offline — showing cached form" banner above the form. */
  isOffline?: boolean;
  /** Optional formId so the renderer can self-fetch via useFormDefinition when fields are not provided. */
  formId?: string;
}

export function Ga10FormsRenderer({
  fields,
  initialValues,
  onSubmit,
  submitting,
  submitLabel = 'Submit',
  enableAiSuggest = true,
  fieldConfigs = {},
  dynamicEnabled = true,
  formKey,
  isOffline = false,
  // `formId` is reserved for the upcoming self-fetch path (Agent F follow-up).
  // It's accepted today so call sites can adopt the new contract without a
  // breaking change when the self-fetch wiring lands.
  formId: _formId,
}: Props) {
  const t = useTranslations();
  const schema = useMemo(() => buildResponseSchema(fields), [fields]);
  const defaultValues = useMemo(
    () => buildDefaults(fields, initialValues),
    [fields, initialValues],
  );

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: 'onBlur',
    reValidateMode: 'onChange',
  });

  const watchedValues = useWatch({ control }) as Record<string, unknown>;

  const { hasDraft, restoreDraft, clearDraft, dismissDraft } = useFormAutosave({
    formKey: formKey ?? '__noop__',
    values: watchedValues,
  });

  const { hidden, disabled, dynamicRequired } = useFormBlocks({
    fields,
    configs: fieldConfigs,
    control,
    setValue,
    enabled: dynamicEnabled,
  });

  const submit = handleSubmit(async (values) => {
    // Dynamic required check (RHF's resolver runs the static Zod schema, which
    // doesn't know about requireWhen). Strip values for hidden fields so we
    // don't persist data the user could not see.
    clearErrors();
    let missing = false;
    const cleaned: FormValues = {};
    for (const f of fields) {
      if (hidden.has(f.name)) continue;
      cleaned[f.name] = values[f.name];
      if (dynamicRequired.has(f.name)) {
        const v = values[f.name];
        const empty = v == null || v === '' || (Array.isArray(v) && v.length === 0);
        if (empty) {
          setError(f.name, { type: 'required', message: 'Required' });
          missing = true;
        }
      }
    }
    if (missing) return;
    await onSubmit(cleaned);
    if (formKey) await clearDraft();
  });

  async function handleRestore() {
    const saved = await restoreDraft();
    if (saved) reset(saved as FormValues);
  }

  return (
    <form onSubmit={submit} style={styles.form} noValidate>
      {isOffline && (
        <Message
          severity="warn"
          text={t('forms.offlineCached')}
          className="w-full justify-start"
        />
      )}
      {formKey && hasDraft && (
        <div style={styles.draftBanner} role="status">
          <span>You have an unsaved draft. Restore it?</span>
          <button type="button" onClick={handleRestore} style={styles.draftRestoreBtn}>
            Restore
          </button>
          <button type="button" onClick={dismissDraft} style={styles.draftDismissBtn}>
            Dismiss
          </button>
        </div>
      )}
      {fields.map((f) => {
        if (hidden.has(f.name)) return null;
        const effectiveField = dynamicRequired.has(f.name) ? { ...f, required: true } : f;
        return (
          <FieldRow
            key={f.name}
            field={effectiveField}
            control={control}
            errors={errors}
            setValue={setValue}
            disabled={submitting || disabled.has(f.name)}
            enableAiSuggest={enableAiSuggest}
          />
        );
      })}
      <button type="submit" disabled={submitting} style={styles.submit}>
        {submitting ? 'Submitting…' : submitLabel}
      </button>
    </form>
  );
}

function buildDefaults(fields: FormField[], initialValues?: FormValues): FormValues {
  const out: FormValues = { ...(initialValues ?? {}) };
  for (const f of fields) {
    if (out[f.name] !== undefined) continue;
    if (f.defaultValue !== undefined) {
      out[f.name] = f.defaultValue;
      continue;
    }
    switch (f.type) {
      case 'checkbox':
      case 'switch':
        out[f.name] = false;
        break;
      case 'multiselect':
        out[f.name] = [];
        break;
      case 'number':
        out[f.name] = undefined;
        break;
      case 'file':
      case 'image':
        out[f.name] = null;
        break;
      default:
        out[f.name] = '';
    }
  }
  return out;
}

const styles: Record<string, React.CSSProperties> = {
  form: { display: 'flex', flexDirection: 'column', gap: 16 },
  submit: {
    alignSelf: 'flex-start',
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '10px 16px',
    fontSize: 14,
    fontWeight: 500,
    cursor: 'pointer',
  },
  draftBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '10px 14px',
    background: '#fef9c3',
    border: '1px solid #fde047',
    borderRadius: 'var(--radius)',
    fontSize: 13,
  },
  draftRestoreBtn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '4px 12px',
    fontSize: 13,
    cursor: 'pointer',
    fontWeight: 500,
  },
  draftDismissBtn: {
    background: 'none',
    border: 'none',
    color: 'var(--color-muted)',
    fontSize: 13,
    cursor: 'pointer',
    padding: 0,
    textDecoration: 'underline',
  },
};
