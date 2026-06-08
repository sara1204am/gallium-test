'use client';

// Form Engine — Editor data bundle.
//
// Thin composition layer over the shared `useFormEngine` hooks tailored to the
// Editor route. It:
//   • resolves the route `[formUid]` (8-hex uid, fallback id) to a workbench
//     form id by scanning `useWorkbenchForms()` — there is NO by-uid endpoint;
//   • loads the full form (incl. `schema`) via `useWorkbenchForm`;
//   • exposes the project languages (for `I18nLabelEditor`) and the catalogs
//     available for choice-field binding, scoped to the form's component;
//   • re-exports the version / undo-status / snapshot / restore / undo / redo
//     hooks the toolbar + drawers consume, under editor-friendly names.
//
// CLIENT FILE — imports nothing from `src/server/*`.

import { useMemo } from 'react';
import {
  useCatalogs,
  useProjectOverview,
  useWorkbenchForm,
  useWorkbenchForms,
} from '../hooks/useFormEngine';

export interface UseEditorFormResult {
  /** Resolved workbench-form id (null until the list resolves / not found). */
  formId: string | null;
  /** The full workbench form (incl. `schema`) once loaded. */
  form: ReturnType<typeof useWorkbenchForm>['data'];
  /** True while the list is resolving or a resolved form is still fetching. */
  isLoading: boolean;
  /** True when the list resolved but no row matched, or a fetch errored. */
  notFound: boolean;
  /** Project languages, in display order (default first). */
  languages: string[];
  /** Default project language code. */
  defaultLanguage: string;
}

/**
 * Resolve `[formUid]` → workbench form + the surrounding project context the
 * Editor needs (languages, loading/not-found states).
 */
export function useEditorForm(formUid: string): UseEditorFormResult {
  const formsQuery = useWorkbenchForms();
  const projectQuery = useProjectOverview();

  const formId = useMemo(() => {
    const rows = formsQuery.data ?? [];
    const byUid = rows.find((f) => f.uid === formUid);
    if (byUid) return byUid.id;
    const byId = rows.find((f) => f.id === formUid);
    return byId?.id ?? null;
  }, [formsQuery.data, formUid]);

  const formQuery = useWorkbenchForm(formId);

  const languages = projectQuery.data?.project.languages ?? ['en'];
  const defaultLanguage = projectQuery.data?.project.defaultLanguage ?? 'en';

  const isLoading =
    formsQuery.isLoading || (formId != null && formQuery.isLoading);
  const notFound =
    !formsQuery.isLoading &&
    (formsQuery.isError ||
      formId == null ||
      formQuery.isError ||
      (formQuery.isSuccess && !formQuery.data));

  return {
    formId,
    form: formQuery.data,
    isLoading,
    notFound,
    languages,
    defaultLanguage,
  };
}

/** Catalogs available for choice-field binding, scoped to the form's component. */
export function useEditorCatalogs(componentId: string | null) {
  return useCatalogs(componentId ?? undefined);
}

// Re-export the version / undo hooks under the names the Editor toolbar +
// drawers use, so the components import only from this bundle.
export {
  useFormVersions,
  useSnapshotForm,
  useRestoreFormVersion,
  useUndoStatus,
  useUndoFormEdit,
  useRedoFormEdit,
} from '../hooks/useFormEngine';
