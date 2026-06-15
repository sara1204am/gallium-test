'use client';

import { useEffect, useImperativeHandle, useMemo, useRef, type CSSProperties, type Ref } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Message } from 'primereact/message';
import {
  buildResponseSchema,
  collectValueNodes,
  evaluate,
  evaluateShowOn,
  isRepeatableNode,
  parse,
  toBool,
  walkLeafFields,
  type FormField,
  type FormNode,
  type RepeatableNode,
} from '@ga10/shared';
import { FormNodes } from './FormNodeRenderer';
import { useFormBlocks } from './useFormBlocks';
import { useFormAutosave } from '@/hooks/useFormAutosave';
import { fieldRegistry } from './registry';
import type {
  CatalogOption,
  FieldBlocks,
  FormValues,
  Ga10FormAppearance,
  Ga10FormChangeMeta,
  Ga10FormHandle,
  RenderMode,
} from './types';
import './forms.css';

/** Map appearance tokens to the CSS custom properties read by `.ga10-form-scope`. */
function appearanceVars(appearance?: Ga10FormAppearance): CSSProperties | undefined {
  if (!appearance) return undefined;
  const vars: Record<string, string> = {};
  if (appearance.accent) vars['--ga10-form-accent'] = appearance.accent;
  if (appearance.surface) vars['--ga10-form-surface'] = appearance.surface;
  if (appearance.radius) vars['--ga10-form-radius'] = appearance.radius;
  if (appearance.fontFamily) vars['--ga10-form-font'] = appearance.fontFamily;
  return Object.keys(vars).length ? (vars as CSSProperties) : undefined;
}

/** Field types that carry no validated value (display-only / non-data). */
const NON_INPUT_TYPES = new Set<FormField['type']>([
  'section',
  'message',
]);

interface Props {
  /** The form tree — flat leaves and/or recursive container/wizard nodes. */
  fields: FormNode[];
  initialValues?: FormValues;
  onSubmit: (values: FormValues) => Promise<void> | void;
  submitting?: boolean;
  submitLabel?: string;
  /** When true, render the AI "Suggest" button on text/textarea fields. */
  enableAiSuggest?: boolean;
  /** Per-field behavior blocks (calc / show-when / require-when) keyed by name. */
  fieldConfigs?: Record<string, FieldBlocks>;
  /** Set to false to short-circuit all behavior-block evaluation. */
  dynamicEnabled?: boolean;
  /**
   * Unique key for IndexedDB draft persistence. When provided, the form
   * auto-saves periodically and offers to restore the draft on reopen.
   */
  formKey?: string;
  /**
   * When true, render a subtle "Offline — showing cached form" banner.
   *
   * DATA-010: the renderer is prop-driven; its `fields`/`catalogs`/`i18n` data
   * source is `resolveForm` (`@/lib/api/form-engine`), which is now
   * connectivity-aware — offline it serves the schema from the `formDefinition`
   * cache and engine strings from the `formEngineTranslation` syncSnapshot. Set
   * this flag from the same connectivity status so the banner reflects that the
   * form is being rendered from the local cache rather than the network.
   */
  isOffline?: boolean;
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
  /**
   * When set, the `<form>` gets this id and the renderer's own submit button is
   * hidden — an external host (e.g. a modal static footer) submits via the HTML
   * `form=` attribute. Omit to keep the built-in submit button.
   */
  formId?: string;
  /**
   * Server-side field errors to surface on the matching fields, keyed by field
   * name. Applied via RHF `setError`; cleared on the next edit/submit. Keys with
   * no matching field should be handled by the host (e.g. a toast).
   */
  externalErrors?: Record<string, string>;
  /** Live value emit (undebounced) — fired whenever the watched values change. */
  onChange?: (values: FormValues, meta: Ga10FormChangeMeta) => void;
  /** Per-form base appearance tokens applied on a `.ga10-form-scope` wrapper. */
  appearance?: Ga10FormAppearance;
  /** Imperative handle: submit/reset/validate/getValues. */
  imperativeRef?: Ref<Ga10FormHandle>;
}

export function Ga10FormsRenderer({
  fields,
  initialValues,
  onSubmit,
  submitting,
  submitLabel,
  enableAiSuggest = true,
  fieldConfigs = {},
  dynamicEnabled = true,
  formKey,
  isOffline = false,
  mode = 'form',
  catalogs,
  values,
  formId,
  externalErrors,
  onChange,
  appearance,
  imperativeRef,
}: Props) {
  if (mode !== 'form') {
    return (
      <Ga10FormsView
        fields={walkLeafFields(fields)}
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
      catalogs={catalogs}
      formId={formId}
      externalErrors={externalErrors}
      onChange={onChange}
      appearance={appearance}
      imperativeRef={imperativeRef}
    />
  );
}

interface InternalProps {
  fields: FormNode[];
  initialValues?: FormValues;
  onSubmit: (values: FormValues) => Promise<void> | void;
  submitting?: boolean;
  submitLabel?: string;
  enableAiSuggest: boolean;
  fieldConfigs: Record<string, FieldBlocks>;
  dynamicEnabled: boolean;
  formKey?: string;
  isOffline: boolean;
  catalogs?: Record<string, CatalogOption[]>;
  formId?: string;
  externalErrors?: Record<string, string>;
  onChange?: (values: FormValues, meta: Ga10FormChangeMeta) => void;
  appearance?: Ga10FormAppearance;
  imperativeRef?: Ref<Ga10FormHandle>;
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
  catalogs,
  formId,
  externalErrors,
  onChange,
  appearance,
  imperativeRef,
}: InternalProps) {
  const t = useTranslations('forms.renderer');
  const tCommon = useTranslations('forms');

  // Top-level value namespace: leaf fields + repeatables (does NOT descend into
  // a repeatable's row schema — that array lives under the repeatable's `name`).
  const valueNodes = useMemo(() => collectValueNodes(fields), [fields]);
  // Leaf input fields only — drive visibility, behaviour blocks, and per-field
  // chrome. Display-only (section/message) and repeatables are excluded.
  const inputFields = useMemo(
    () =>
      valueNodes.filter(
        (n): n is FormField => !isRepeatableNode(n) && !NON_INPUT_TYPES.has(n.type),
      ),
    [valueNodes],
  );
  // Schema is built from the FULL tree so repeatables validate as arrays of rows.
  const schema = useMemo(() => buildResponseSchema(fields), [fields]);
  const defaultValues = useMemo(
    () => buildDefaults(valueNodes, initialValues),
    [valueNodes, initialValues],
  );

  const {
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    reset,
    getValues,
    trigger,
    formState: { errors, isValid, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: 'onBlur',
    reValidateMode: 'onChange',
  });

  const watchedValues = useWatch({ control }) as Record<string, unknown>;

  // Surface server-side field errors on the matching fields (the host computes
  // these from an API response; keys with no field are toasted by the host).
  useEffect(() => {
    if (!externalErrors) return;
    for (const [name, message] of Object.entries(externalErrors)) {
      if (message) setError(name, { type: 'server', message });
    }
  }, [externalErrors, setError]);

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
  // failure fails-open (field stays visible) so a malformed expression never
  // strands data the user can't reach.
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
  }, [inputFields]);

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

  // Structured `showOn` is the canonical conditional model (it supersedes the
  // legacy `visibleIf` string DSL). `lowerSchema` carries authored `showOn`
  // through to the runtime schema, so the renderer evaluates it here against the
  // live values. Undefined `showOn` → always visible; evaluation never throws.
  const showOnHidden = useMemo(() => {
    const out = new Set<string>();
    for (const f of inputFields) {
      if (f.showOn && !evaluateShowOn(f.showOn, watchedValues ?? {})) out.add(f.name);
    }
    return out;
  }, [inputFields, watchedValues]);

  const isHidden = (name: string) =>
    hidden.has(name) || visibleIfHidden.has(name) || showOnHidden.has(name);

  const submit = handleSubmit(async (vals) => {
    // Dynamic required check (RHF's resolver runs the static Zod schema, which
    // doesn't know about requireWhen). Strip values for hidden fields so we
    // don't persist data the user could not see.
    clearErrors();
    let missing = false;
    const cleaned: FormValues = {};
    for (const node of valueNodes) {
      if (isRepeatableNode(node)) {
        // Repeatable: copy its whole array value as-is (rows already validated).
        cleaned[node.name] = vals[node.name];
        continue;
      }
      const f = node;
      if (isHidden(f.name)) continue;
      cleaned[f.name] = vals[f.name];
      if (dynamicRequired.has(f.name)) {
        const v = vals[f.name];
        const empty = v == null || v === '' || (Array.isArray(v) && v.length === 0);
        if (empty) {
          setError(f.name, { type: 'required', message: t('required') });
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

  // Live value emit (undebounced). Fires only when the watched values (or the
  // valid/dirty meta) ACTUALLY change — not on every render. `onChange` is held
  // in a ref so an inline (unmemoized) callback that calls setState in the parent
  // does NOT create a re-render loop. `useWatch` returns a fresh object each
  // render, so a serialized snapshot is the change signal.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lastEmitRef = useRef<string | null>(null);
  useEffect(() => {
    if (!onChangeRef.current) return;
    const snapshot = JSON.stringify({ v: watchedValues ?? {}, isValid, isDirty });
    if (snapshot === lastEmitRef.current) return;
    lastEmitRef.current = snapshot;
    onChangeRef.current((watchedValues ?? {}) as FormValues, { isValid, isDirty });
  }, [watchedValues, isValid, isDirty]);

  // Imperative handle for hosts that drive the form from outside.
  useImperativeHandle(
    imperativeRef,
    (): Ga10FormHandle => ({
      submit: () => void submit(),
      reset: (values?: FormValues) => reset(values),
      validate: () => trigger(),
      getValues: () => getValues(),
    }),
    [submit, reset, trigger, getValues],
  );

  const scopeStyle = appearanceVars(appearance);

  return (
    <form
      id={formId}
      onSubmit={submit}
      className={scopeStyle ? 'ga10-form ga10-form-scope' : 'ga10-form'}
      style={scopeStyle}
      noValidate
    >
      {isOffline && (
        <Message severity="warn" text={tCommon('offlineCached')} className="w-full justify-content-start" />
      )}
      {formKey && hasDraft && (
        <div className="form-draft-banner" role="status">
          <i className="pi pi-history" aria-hidden />
          <span>{t('draftAvailable')}</span>
          <span className="form-draft-spacer" />
          <Button type="button" onClick={handleRestore} size="small" label={t('restore')} />
          <Button type="button" onClick={dismissDraft} size="small" text label={t('dismiss')} />
        </div>
      )}
      <FormNodes
        nodes={fields}
        ctx={{
          control,
          errors,
          setValue,
          trigger,
          catalogs,
          enableAiSuggest,
          submitting,
          isHidden,
          isDisabled: (name) => disabled.has(name),
          dynamicRequired,
        }}
      />
      {/* Built-in submit is hidden when an external host (modal footer) drives
          the form via the `form=` attribute on its own button. */}
      {!formId && (
        <div className="form-actions">
          <Button
            type="submit"
            disabled={submitting}
            loading={submitting}
            icon="pi pi-send"
            label={submitLabel ?? t('submit')}
          />
        </div>
      )}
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
  // REQ-14: read-only render. Card / table modes render the field list as a dl;
  // print and summary use the same primitives so the PDF and AI summary paths
  // share styling with the on-screen detail page.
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
              {f.help && mode !== 'table' && <span className="form-view-help">{f.help}</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function buildDefaults(
  nodes: Array<FormField | RepeatableNode>,
  initialValues?: FormValues,
): FormValues {
  const out: FormValues = { ...(initialValues ?? {}) };
  for (const node of nodes) {
    if (out[node.name] !== undefined) continue;
    if (isRepeatableNode(node)) {
      // A repeatable defaults to an empty list (the user adds rows).
      out[node.name] = [];
      continue;
    }
    const f = node;
    if (f.defaultValue !== undefined) {
      out[f.name] = f.defaultValue;
      continue;
    }
    switch (f.type) {
      case 'checkbox':
      case 'switch':
      case 'consent':
        out[f.name] = false;
        break;
      case 'multiselect':
        out[f.name] = [];
        break;
      case 'matrix':
      case 'group':
        out[f.name] = f.type === 'group' ? [] : {};
        break;
      case 'number':
      case 'rating':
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
