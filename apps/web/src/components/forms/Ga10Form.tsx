'use client';

// <Ga10Form> — the SINGLE public door to the form runtime.
//
// Admin-authored (`formId`) and hand-written (`schema`) forms render and emit
// IDENTICALLY through this one component (convergence, REQUIREMENTS R6). It is a
// thin wrapper over the internal `Ga10FormsRenderer` engine — no rendering logic
// is duplicated here.
//
//   <Ga10Form schema={fields} initialValues={…} onChange={…} onSubmit={…}
//             appearance={{ accent, surface, radius, fontFamily }} ref={ref} />
//   <Ga10Form formId="…" onSubmit={…} />   // resolves by id (suspense)
//
// `formId | schema` are mutually exclusive (XOR) — passing both or neither is a
// developer error and throws at render. The `formId` path resolves via
// `useResolvedForm` (TanStack `useSuspenseQuery`); the host supplies a
// <Suspense> boundary (loading) and an error boundary (failure), per SPEC §1.4.

import { forwardRef } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { FormField, FormNode } from '@ga10/shared';
import { resolveForm } from '@/lib/api/form-engine';
import { Ga10FormsRenderer } from './Ga10FormsRenderer';
import type {
  CatalogOption,
  FormValues,
  Ga10FormAppearance,
  Ga10FormChangeMeta,
  Ga10FormHandle,
} from './types';

export interface Ga10FormProps {
  /** Hand-written runtime schema (manual path) — leaves and/or recursive
   *  container/wizard/array nodes. XOR with `formId`. */
  schema?: FormNode[];
  /** Published form id to resolve and render (admin path). XOR with `schema`. */
  formId?: string;
  /** Initial values; merged over resolved/record values. */
  initialValues?: FormValues;
  /** Live, undebounced value emit. */
  onChange?: (values: FormValues, meta: Ga10FormChangeMeta) => void;
  /** Final submit handler. */
  onSubmit: (values: FormValues) => Promise<void> | void;
  /** Per-form base appearance tokens (CSS vars on a `.ga10-form-scope` wrapper). */
  appearance?: Ga10FormAppearance;
  submitLabel?: string;
  submitting?: boolean;
  enableAiSuggest?: boolean;
  /** Pre-resolved catalogs (manual path); the `formId` path resolves its own. */
  catalogs?: Record<string, CatalogOption[]>;
  /** Entity link used to prefill values on the `formId` path. */
  recordId?: string | null;
  recordModel?: string | null;
  /** Server-side field errors to surface on the matching fields (keyed by name). */
  externalErrors?: Record<string, string>;
  /**
   * Sets the inner `<form>` element id and hides the built-in submit button, so
   * an external host (e.g. a modal static footer) can submit via the HTML
   * `form=` attribute. Distinct from `formId` (which resolves a published form).
   */
  domId?: string;
}

/** TanStack suspense resolver for the `formId` path. */
function useResolvedForm(
  formId: string,
  opts: { recordId?: string | null; recordModel?: string | null },
) {
  return useSuspenseQuery({
    queryKey: ['ga10form', 'resolve', formId, opts.recordId ?? null, opts.recordModel ?? null],
    queryFn: () => resolveForm(formId, opts),
  });
}

// `domId` maps to the renderer's `formId` (the HTML id), so it is omitted here
// and threaded explicitly.
type RendererPassthrough = Omit<
  Ga10FormProps,
  'schema' | 'formId' | 'recordId' | 'recordModel' | 'domId'
>;

function ResolvedForm({
  formId,
  recordId,
  recordModel,
  initialValues,
  catalogs,
  imperativeRef,
  domId,
  ...rest
}: {
  formId: string;
  recordId?: string | null;
  recordModel?: string | null;
  imperativeRef: React.Ref<Ga10FormHandle>;
  domId?: string;
} & RendererPassthrough) {
  const { data } = useResolvedForm(formId, { recordId, recordModel });
  const merged: FormValues = {
    ...((data.initialValues as FormValues | null) ?? {}),
    ...(initialValues ?? {}),
  };
  return (
    <Ga10FormsRenderer
      fields={data.schema as FormField[]}
      catalogs={catalogs ?? (data.catalogs as Record<string, CatalogOption[]>)}
      initialValues={merged}
      imperativeRef={imperativeRef}
      formId={domId}
      {...rest}
    />
  );
}

export const Ga10Form = forwardRef<Ga10FormHandle, Ga10FormProps>(function Ga10Form(
  { schema, formId, recordId, recordModel, domId, ...rest },
  ref,
) {
  const hasSchema = Array.isArray(schema);
  const hasFormId = typeof formId === 'string' && formId.length > 0;
  if (hasSchema === hasFormId) {
    throw new Error(
      '<Ga10Form> requires exactly one of `schema` (manual) or `formId` (admin) — received ' +
        (hasSchema ? 'both' : 'neither') +
        '.',
    );
  }

  if (hasSchema) {
    return (
      <Ga10FormsRenderer
        fields={schema as FormNode[]}
        imperativeRef={ref}
        formId={domId}
        {...rest}
      />
    );
  }

  return (
    <ResolvedForm
      formId={formId as string}
      recordId={recordId}
      recordModel={recordModel}
      imperativeRef={ref}
      domId={domId}
      {...rest}
    />
  );
});
