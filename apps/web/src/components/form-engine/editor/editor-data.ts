'use client';

// Form Engine editor — TanStack Query data hooks.
//
// FE-5 (visual schema editor). All reads/writes for the editor route go
// through these hooks. Wired by FE-INT to the live FE-2 `/api/form-engine/*`
// Route Handlers; `mock-data.ts` is retained as a Storybook-only fixture.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  FieldElement,
  FormEngineCatalog,
  FormEngineFormVersion,
  TableColumnDef,
  WorkbenchForm,
} from '@ga10/shared';
import {
  getWorkbenchForm,
  listCatalogs,
  updateWorkbenchForm,
} from '@/lib/api/form-engine';
import { call, getCsrfToken } from '@/lib/api/client';

/** Stable query keys for the editor surface. */
export const editorKeys = {
  form: (formUid: string) => ['form-engine', 'workbench-form', formUid] as const,
  catalogs: (componentId: string | null) =>
    ['form-engine', 'catalogs', componentId] as const,
  versions: (formId: string) => ['form-engine', 'versions', formId] as const,
};

/** Reusable fetch helper that adds CSRF token for mutating requests. */
async function callWithCsrf<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.body ? { 'content-type': 'application/json' } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  const csrf = getCsrfToken();
  if (csrf) headers['x-csrf-token'] = csrf;
  return call<T>(path, { ...init, headers });
}

/** Load the workbench form being edited. */
export function useWorkbenchForm(formUid: string) {
  return useQuery({
    queryKey: editorKeys.form(formUid),
    queryFn: () => getWorkbenchForm(formUid),
  });
}

/** Load the catalogs available for choice-field binding. */
export function useCatalogs(componentId: string | null) {
  return useQuery({
    queryKey: editorKeys.catalogs(componentId),
    queryFn: () => listCatalogs(componentId ?? undefined),
  });
}

/**
 * Version-list metadata for the history panel. The
 * `GET .../versions` endpoint returns metadata rows (no full field payload);
 * a row is widened to `FormEngineFormVersion` shape with an empty `fields`
 * array — the editor only renders the metadata.
 */
interface VersionMetaRow {
  version: number;
  savedAt: string;
  notes: string;
  fieldCount: number;
  changeSummary: Record<string, unknown> | null;
}

/** Load the version-history snapshots for the right panel. */
export function useFormVersions(formId: string, enabled: boolean) {
  return useQuery({
    queryKey: editorKeys.versions(formId),
    enabled,
    queryFn: async (): Promise<FormEngineFormVersion[]> => {
      const rows = await callWithCsrf<VersionMetaRow[]>(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/versions`,
      );
      return rows.map((r) => ({
        id: r.version,
        formId,
        version: r.version,
        fields: [],
        choiceLists: {},
        changeSummary: r.changeSummary,
        notes: r.notes,
        savedAt: r.savedAt,
      }));
    },
  });
}

/** Payload for an explicit "Save version" action. */
export interface SaveFormInput {
  formUid: string;
  fields: FieldElement[];
  columns?: TableColumnDef[];
  notes: string;
}

/** Result of a save — the new version number. */
export interface SaveFormResult {
  version: number;
}

/**
 * Persist the current schema and snapshot a new version: autosave the fields
 * via `PUT /workbench-forms/:id`, then `POST .../versions` to snapshot.
 * On success the workbench-form + versions queries are invalidated.
 */
export function useSaveForm() {
  const queryClient = useQueryClient();
  return useMutation<SaveFormResult, Error, SaveFormInput>({
    mutationFn: async ({ formUid, fields, columns, notes }) => {
      await updateWorkbenchForm(formUid, { fields, columns });
      const result = await callWithCsrf<{ version: number }>(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formUid)}/versions`,
        { method: 'POST', body: JSON.stringify({ notes }) },
      );
      return { version: result.version };
    },
    onSuccess: (result, { formUid, fields, columns }) => {
      queryClient.setQueryData<WorkbenchForm>(editorKeys.form(formUid), (prev) =>
        prev
          ? {
              ...prev,
              fields,
              columns: columns ?? prev.columns,
              currentVersion: result.version,
            }
          : prev,
      );
      void queryClient.invalidateQueries({
        queryKey: editorKeys.versions(formUid),
      });
    },
  });
}

/** Result of an undo/redo operation. */
export interface UndoRedoResult {
  fields: FieldElement[];
  description: string;
}

/**
 * Undo the last server-recorded schema change, then refetch the live form so
 * the canvas reflects the restored state.
 */
export function useUndoForm() {
  const queryClient = useQueryClient();
  return useMutation<UndoRedoResult, Error, { formUid: string }>({
    mutationFn: async ({ formUid }) => {
      const res = await callWithCsrf<{
        ok: boolean;
        entry: { description?: string } | null;
      }>(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formUid)}/undo`,
        { method: 'POST', body: '{}' },
      );
      const fresh = await getWorkbenchForm(formUid);
      queryClient.setQueryData(editorKeys.form(formUid), fresh);
      return { fields: fresh.fields, description: res.entry?.description ?? '' };
    },
  });
}

/** Redo the last undone schema change. */
export function useRedoForm() {
  const queryClient = useQueryClient();
  return useMutation<UndoRedoResult, Error, { formUid: string }>({
    mutationFn: async ({ formUid }) => {
      const res = await callWithCsrf<{
        ok: boolean;
        entry: { description?: string } | null;
      }>(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formUid)}/redo`,
        { method: 'POST', body: '{}' },
      );
      const fresh = await getWorkbenchForm(formUid);
      queryClient.setQueryData(editorKeys.form(formUid), fresh);
      return { fields: fresh.fields, description: res.entry?.description ?? '' };
    },
  });
}

/** Restore an old version as a fresh snapshot. */
export function useRestoreVersion() {
  const queryClient = useQueryClient();
  return useMutation<
    SaveFormResult,
    Error,
    { formUid: string; version: FormEngineFormVersion }
  >({
    mutationFn: async ({ formUid, version }) => {
      const result = await callWithCsrf<{ version: number }>(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formUid)}/versions/${version.version}/restore`,
        { method: 'POST', body: '{}' },
      );
      return { version: result.version };
    },
    onSuccess: async (_result, { formUid }) => {
      // The restore overwrites the live form server-side — refetch to sync.
      const fresh = await getWorkbenchForm(formUid);
      queryClient.setQueryData(editorKeys.form(formUid), fresh);
      void queryClient.invalidateQueries({ queryKey: editorKeys.versions(formUid) });
    },
  });
}

/** A field-level catalog summary, used by the field-detail binding picker. */
export type CatalogSummary = Pick<
  FormEngineCatalog,
  'id' | 'name' | 'uid' | 'aliases' | 'editable'
>;
