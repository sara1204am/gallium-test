'use client';

import { useMemo } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { Message } from 'primereact/message';
import { buildResponseSchema, evaluate, parse, toBool, type FieldBlocks, type FormField } from '@ga10/shared';
import { FieldRow } from './FieldRow';
import { useFormBlocks } from './useFormBlocks';
import { useFormAutosave } from '@/hooks/useFormAutosave';
import { fieldRegistry } from './registry';
import type { CatalogOption, FormValues, RenderMode } from './types';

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
  /**
   * REQ-14: render mode. `form` (default) is interactive; everything else
   * renders the field's `viewComponent` for the corresponding consumer
   * (detail page, card list, table cell, print, AI summary).
   */
  mode?: RenderMode;
  /** Pre-resolved catalogs (REQ-2 resolver payload). Required for select-like view modes. */
  catalogs?: Record<string, CatalogOption[]>;
  /** Values to display in non-form modes. */
  values?: FormValues;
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
  mode = 'form',
  catalogs,
  values,
}: Props) {
  if (mode !== 'form') {
    return (
      <Ga10FormsView
        fields={fields}
        values={values ?? initialValues ?? {}}
        mode={mode}
        catalogs={catalogs}
      />
    );
  }

  return (
    <Ga10FormsRendererInternal
      fields={fields}
      initialValues={initialValues}
      onSubmit={onSubmit}
      submitting={submitting}
      submitLabel={submitLabel}
      enableAiSuggest={enableAiSuggest}
      fieldConfigs={fieldConfigs}
      dynamicEnabled={dynamicEnabled}
      formKey={formKey}
      isOffline={isOffline}
    />
  );
}

interface InternalProps {
  fields: FormField[];
  initialValues?: FormValues;
  onSubmit: (values: FormValues) => Promise<void> | void;
  submitting?: boolean;
  submitLabel: string;
  enableAiSuggest: boolean;
  fieldConfigs: Record<string, FieldBlocks>;
  dynamicEnabled: boolean;
  formKey?: string;
  isOffline: boolean;
}

function Ga10FormsRendererInternal({
  fields,
  initialValues,
  onSubmit,
  submitting,
  submitLabel,
  enableAiSuggest,
  fieldConfigs,
  dynamicEnabled,
  formKey,
  isOffline,
}: InternalProps) {
  const t = useTranslations();
  // Section headings are display-only: keep them for rendering, but exclude
  // them from the validation schema, defaults, visibility, and submit payload.
  const inputFields = useMemo(() => fields.filter((f) => f.type !== 'section'), [fields]);
  const schema = useMemo(() => buildResponseSchema(inputFields), [inputFields]);
  const defaultValues = useMemo(
    () => buildDefaults(inputFields, initialValues),
    [inputFields, initialValues],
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
    fields: inputFields,
    configs: fieldConfigs,
    control,
    setValue,
    enabled: dynamicEnabled,
  });

  // REQ-5: schema-level conditional visibility. Pre-parse every `visibleIf`
  // expression once; re-evaluate against the live values each render. A parse
  // failure fails-open (the field stays visible) so a malformed expression
  // never strands data the user can't reach.
  const visibleIfAsts = useMemo(() => {
    const out = new Map<string, ReturnType<typeof parse>>();
    for (const f of inputFields) {
      if (f.visibleIf) {
        try {
          out.set(f.name, parse(f.visibleIf));
        } catch {
          // ignore — treated as always-visible
        }
      }
    }
    return out;
  }, [fields]);

  const visibleIfHidden = useMemo(() => {
    const out = new Set<string>();
    for (const [name, ast] of visibleIfAsts) {
      try {
        if (!toBool(evaluate(ast, watchedValues ?? {}))) out.add(name);
      } catch {
        // fail-open
      }
    }
    return out;
  }, [visibleIfAsts, watchedValues]);

  const isHidden = (name: string) => hidden.has(name) || visibleIfHidden.has(name);

  const submit = handleSubmit(async (values) => {
    // Dynamic required check (RHF's resolver runs the static Zod schema, which
    // doesn't know about requireWhen). Strip values for hidden fields so we
    // don't persist data the user could not see.
    clearErrors();
    let missing = false;
    const cleaned: FormValues = {};
    for (const f of inputFields) {
      if (isHidden(f.name)) continue;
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
        if (isHidden(f.name)) return null;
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

interface ViewProps {
  fields: FormField[];
  values: FormValues;
  mode: Exclude<RenderMode, 'form'>;
  catalogs?: Record<string, CatalogOption[]>;
}

function Ga10FormsView({ fields, values, mode, catalogs }: ViewProps) {
  // REQ-14: read-only render. Card / table modes render the field list as a
  // dl; print and summary use the same primitives so the PDF and AI summary
  // paths share styling with the on-screen detail page.
  const wrapperClass =
    mode === 'card'
      ? 'form-view form-view-card'
      : mode === 'table'
      ? 'form-view form-view-table'
      : mode === 'print'
      ? 'form-view form-view-print'
      : mode === 'summary'
      ? 'form-view form-view-summary'
      : 'form-view form-view-detail';
  // REQ-17: a field flagged `pdf.hidden` is omitted from print mode (the PDF
  // export honors the same flag server-side). Other read modes still show it.
  const visibleFields =
    mode === 'print'
      ? fields.filter((f) => !(f as { pdf?: { hidden?: boolean } }).pdf?.hidden)
      : fields;
  return (
    <dl className={wrapperClass}>
      {visibleFields.map((f) => {
        if (f.type === 'section') {
          return (
            <h3 key={f.name} className="form-view-section">
              {f.label ?? ''}
            </h3>
          );
        }
        const entry = fieldRegistry.get(f.type);
        const ViewComponent = entry?.viewComponent;
        return (
          <div key={f.name} className="form-view-row">
            <dt className="form-view-label">{f.label ?? f.name}</dt>
            <dd className="form-view-value">
              {ViewComponent ? (
                <ViewComponent field={f} value={values[f.name]} mode={mode} catalogs={catalogs} />
              ) : (
                <span className="form-view-unsupported">({f.type})</span>
              )}
              {f.help && mode !== 'table' && (
                <span className="form-view-help">{f.help}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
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
