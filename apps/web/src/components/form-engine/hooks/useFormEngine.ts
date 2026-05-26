'use client';

// Form Engine — TanStack Query hooks (Phase 2d).
//
// All Form Engine authoring UI data flows through these hooks. They wrap the
// `/api/form-engine/*` client module (`@/lib/api/form-engine`). Mutations
// invalidate the relevant query keys so the dashboard / workbench / editor
// refresh. CLIENT FILE: imports nothing from `src/server/*`.
//
// The editor-specific hook bundle (`editor/editor-data.ts`) is deferred to the
// Editor screen task — every primitive it needs (autosave, versions, undo/redo,
// resolve, files) is exposed by the client API below.

import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  aiCatalogReview,
  aiGenerateConstraintMessage,
  aiGenerateExpression,
  aiGenerateSchema,
  aiImproveField,
  aiAnalyze,
  aiSuggestFields,
  aiTranslateSchema,
  aiTranslateText,
  approveWorkbenchForm,
  autosaveWorkbenchForm,
  bulkDeleteWorkbenchForms,
  createCatalog,
  createComponent,
  createService,
  createTemplate,
  createWorkbenchForm,
  deleteCatalog,
  deleteComponent,
  deleteFile,
  deleteService,
  deleteWorkbenchForm,
  getAICapabilities,
  getCatalog,
  getComponent,
  getFileMeta,
  getFormAnalytics,
  getProjectOverview,
  getService,
  getServiceForms,
  getUndoStatus,
  getWorkbenchForm,
  listCatalogs,
  listComponents,
  listFormVersions,
  listServices,
  listTemplates,
  listWorkbenchForms,
  publishPackage,
  redoFormEdit,
  resolveForm,
  restoreFormVersion,
  seedFromTemplate,
  setServiceForms,
  snapshotForm,
  syncGeneralInfoForm,
  undoFormEdit,
  updateCatalog,
  updateComponent,
  updateService,
  uploadFile,
  type ComponentCreateInput,
  type ComponentUpdateInput,
  type CreateCatalogInput,
  type CreateTemplateInput,
  type PublishResult,
  type ServiceCreateInput,
  type ServiceUpdateInput,
  type UpdateCatalogInput,
  type WorkbenchFormCreateInput,
  type WorkbenchFormQuery,
} from '@/lib/api/form-engine';

/** Stable query-key roots — keep grouped so invalidation is predictable. */
export const formEngineKeys = {
  all: ['form-engine'] as const,
  project: () => [...formEngineKeys.all, 'project'] as const,
  components: () => [...formEngineKeys.all, 'components'] as const,
  component: (id: string) => [...formEngineKeys.all, 'component', id] as const,
  services: (componentId?: string) =>
    [...formEngineKeys.all, 'services', componentId ?? 'all'] as const,
  service: (id: string) => [...formEngineKeys.all, 'service', id] as const,
  serviceForms: (id: string) =>
    [...formEngineKeys.all, 'service', id, 'forms'] as const,
  catalogs: (componentId?: string) =>
    [...formEngineKeys.all, 'catalogs', componentId ?? 'all'] as const,
  catalog: (id: string) => [...formEngineKeys.all, 'catalog', id] as const,
  workbenchForms: (query: WorkbenchFormQuery) =>
    [...formEngineKeys.all, 'workbench-forms', query] as const,
  workbenchForm: (id: string) =>
    [...formEngineKeys.all, 'workbench-form', id] as const,
  formVersions: (formId: string) =>
    [...formEngineKeys.all, 'workbench-form', formId, 'versions'] as const,
  undoStatus: (formId: string) =>
    [...formEngineKeys.all, 'workbench-form', formId, 'undo-status'] as const,
  templates: () => [...formEngineKeys.all, 'templates'] as const,
  analytics: (formId: string) =>
    [...formEngineKeys.all, 'analytics', formId] as const,
  resolve: (formId: string, recordId?: string | null) =>
    [...formEngineKeys.all, 'resolve', formId, recordId ?? null] as const,
  fileMeta: (fileKey: string) =>
    [...formEngineKeys.all, 'file-meta', fileKey] as const,
};

// ─── Project & components ────────────────────────────────────────────────────

/** The singleton project + its components — backs the dashboard. */
export function useProjectOverview() {
  return useQuery({
    queryKey: formEngineKeys.project(),
    queryFn: getProjectOverview,
  });
}

export function useComponents() {
  return useQuery({
    queryKey: formEngineKeys.components(),
    queryFn: listComponents,
  });
}

export function useComponent(id: string | null) {
  return useQuery({
    queryKey: formEngineKeys.component(id ?? ''),
    queryFn: () => getComponent(id as string),
    enabled: id != null && id !== '',
  });
}

export function useCreateComponent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ComponentCreateInput) => createComponent(input),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.components() });
      void qc.invalidateQueries({ queryKey: formEngineKeys.project() });
    },
  });
}

export function useUpdateComponent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ComponentUpdateInput }) =>
      updateComponent(id, input),
    onSettled: (_data, _err, vars) => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.component(vars.id) });
      void qc.invalidateQueries({ queryKey: formEngineKeys.components() });
      void qc.invalidateQueries({ queryKey: formEngineKeys.project() });
    },
  });
}

export function useDeleteComponent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteComponent(id),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.components() });
      void qc.invalidateQueries({ queryKey: formEngineKeys.project() });
    },
  });
}

/** Sync the per-component General-Information master form. */
export function useSyncGeneralInfoForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (componentId: string) => syncGeneralInfoForm(componentId),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

// ─── Services ────────────────────────────────────────────────────────────────

export function useServices(componentId?: string) {
  return useQuery({
    queryKey: formEngineKeys.services(componentId),
    queryFn: () => listServices(componentId),
  });
}

export function useService(id: string | null) {
  return useQuery({
    queryKey: formEngineKeys.service(id ?? ''),
    queryFn: () => getService(id as string),
    enabled: id != null && id !== '',
  });
}

export function useCreateService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ServiceCreateInput) => createService(input),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'services'],
      });
    },
  });
}

export function useUpdateService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ServiceUpdateInput }) =>
      updateService(id, input),
    onSettled: (_data, _err, vars) => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.service(vars.id) });
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'services'],
      });
    },
  });
}

export function useDeleteService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteService(id),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'services'],
      });
    },
  });
}

/** The workbench-form ids assigned to a service. */
export function useServiceForms(serviceId: string | null) {
  return useQuery({
    queryKey: formEngineKeys.serviceForms(serviceId ?? ''),
    queryFn: () => getServiceForms(serviceId as string),
    enabled: serviceId != null && serviceId !== '',
  });
}

export function useSetServiceForms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ serviceId, formIds }: { serviceId: string; formIds: string[] }) =>
      setServiceForms(serviceId, formIds),
    onSettled: (_data, _err, vars) => {
      void qc.invalidateQueries({
        queryKey: formEngineKeys.serviceForms(vars.serviceId),
      });
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'services'],
      });
    },
  });
}

// ─── Catalogs ────────────────────────────────────────────────────────────────

export function useCatalogs(componentId?: string) {
  return useQuery({
    queryKey: formEngineKeys.catalogs(componentId),
    queryFn: () => listCatalogs(componentId),
  });
}

export function useCatalog(id: string | null) {
  return useQuery({
    queryKey: formEngineKeys.catalog(id ?? ''),
    queryFn: () => getCatalog(id as string),
    enabled: id != null && id !== '',
  });
}

export function useCreateCatalog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCatalogInput) => createCatalog(input),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'catalogs'],
      });
    },
  });
}

export function useUpdateCatalog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCatalogInput }) =>
      updateCatalog(id, input),
    onSettled: (_data, _err, vars) => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.catalog(vars.id) });
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'catalogs'],
      });
    },
  });
}

export function useDeleteCatalog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteCatalog(id),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'catalogs'],
      });
    },
  });
}

// ─── Workbench forms ─────────────────────────────────────────────────────────

export function useWorkbenchForms(query: WorkbenchFormQuery = {}) {
  return useQuery({
    queryKey: formEngineKeys.workbenchForms(query),
    queryFn: () => listWorkbenchForms(query),
    // Forms move through the ingest pipeline (uploaded → analyzing → ready).
    // The real-time `form-engine:analyze:*` WS events were removed in the
    // Phase 0 teardown (rebuilt in Phase 7), so until they return this poll is
    // the ONLY reconciliation: refresh every 3s while any form is analyzing,
    // and stop once nothing is in flight.
    refetchInterval: (q) => {
      const data = q.state.data as Array<{ status?: string }> | undefined;
      return data?.some((f) => f.status === 'analyzing') ? 3000 : false;
    },
  });
}

export function useWorkbenchForm(id: string | null) {
  return useQuery({
    queryKey: formEngineKeys.workbenchForm(id ?? ''),
    queryFn: () => getWorkbenchForm(id as string),
    enabled: id != null && id !== '',
    // Same self-healing poll as the list: keep refreshing a single form while
    // it is mid-analysis so a missed update never leaves it stuck.
    refetchInterval: (q) => {
      const data = q.state.data as { status?: string } | undefined;
      return data?.status === 'analyzing' ? 3000 : false;
    },
  });
}

/**
 * Enqueue the async AI analyze job for a workbench form (Phase 8b). Live
 * progress arrives over the `form-engine:analyze:*` WS events (see
 * `useWorkbenchIngestProgress`); on settle we invalidate the workbench-forms
 * queries so the poll-based fallback also reconciles status → analyzing.
 */
export function useAnalyzeWorkbenchForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workbenchFormId: string) => aiAnalyze(workbenchFormId),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

/** Enqueue the async AI schema-translation job for a workbench form (Phase 8b). */
export function useTranslateWorkbenchForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      workbenchFormId: string;
      targetLanguages?: string[];
      sourceLanguage?: string;
      formContext?: string;
    }) => aiTranslateSchema(input),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

export function useCreateWorkbenchForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: WorkbenchFormCreateInput = {}) =>
      createWorkbenchForm(input),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

/**
 * Autosave a workbench form. Editors debounce this themselves; deliberately NO
 * invalidation of the workbench-form query on settle (the editor owns the
 * in-memory draft and a refetch would clobber unsaved keystrokes). We DO
 * refresh the undo-status query — the server appends an undo-log checkpoint
 * per schema/columns autosave, and the toolbar Undo button is driven by it.
 */
export function useAutosaveWorkbenchForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      formId,
      input,
    }: {
      formId: string;
      input: Parameters<typeof autosaveWorkbenchForm>[1];
    }) => autosaveWorkbenchForm(formId, input),
    onSettled: (_data, _err, vars) => {
      void qc.invalidateQueries({
        queryKey: formEngineKeys.undoStatus(vars.formId),
      });
    },
  });
}

export function useDeleteWorkbenchForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteWorkbenchForm(id),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

/** Bulk-delete every non-common-fields form ("Reset workbench"). */
export function useBulkDeleteWorkbenchForms() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => bulkDeleteWorkbenchForms(),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

export function useApproveWorkbenchForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (formId: string) => approveWorkbenchForm(formId),
    onSettled: (_data, _err, formId) => {
      void qc.invalidateQueries({
        queryKey: formEngineKeys.workbenchForm(formId),
      });
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

// ─── Versions ─────────────────────────────────────────────────────────────────

export function useFormVersions(formId: string | null) {
  return useQuery({
    queryKey: formEngineKeys.formVersions(formId ?? ''),
    queryFn: () => listFormVersions(formId as string),
    enabled: formId != null && formId !== '',
  });
}

export function useSnapshotForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      formId,
      input,
    }: {
      formId: string;
      input?: { notes?: string; label?: string | null };
    }) => snapshotForm(formId, input),
    onSettled: (_data, _err, vars) => {
      void qc.invalidateQueries({
        queryKey: formEngineKeys.formVersions(vars.formId),
      });
      // Refresh the form too — `currentVersion` advances on a successful
      // snapshot and the toolbar `v{n}` pill is driven by it.
      void qc.invalidateQueries({
        queryKey: formEngineKeys.workbenchForm(vars.formId),
      });
    },
  });
}

export function useRestoreFormVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ formId, version }: { formId: string; version: number }) =>
      restoreFormVersion(formId, version),
    onSettled: (_data, _err, vars) => {
      void qc.invalidateQueries({
        queryKey: formEngineKeys.formVersions(vars.formId),
      });
      void qc.invalidateQueries({
        queryKey: formEngineKeys.workbenchForm(vars.formId),
      });
    },
  });
}

// ─── Undo / redo ────────────────────────────────────────────────────────────

export function useUndoStatus(formId: string | null) {
  return useQuery({
    queryKey: formEngineKeys.undoStatus(formId ?? ''),
    queryFn: () => getUndoStatus(formId as string),
    enabled: formId != null && formId !== '',
  });
}

export function useUndoFormEdit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (formId: string) => undoFormEdit(formId),
    onSettled: (_data, _err, formId) => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.undoStatus(formId) });
      void qc.invalidateQueries({
        queryKey: formEngineKeys.workbenchForm(formId),
      });
    },
  });
}

export function useRedoFormEdit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (formId: string) => redoFormEdit(formId),
    onSettled: (_data, _err, formId) => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.undoStatus(formId) });
      void qc.invalidateQueries({
        queryKey: formEngineKeys.workbenchForm(formId),
      });
    },
  });
}

// ─── Templates ──────────────────────────────────────────────────────────────

export function useTemplates() {
  return useQuery({
    queryKey: formEngineKeys.templates(),
    queryFn: listTemplates,
  });
}

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTemplateInput) => createTemplate(input),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.templates() });
    },
  });
}

/** Clone a template into a new workbench form on the singleton project. */
export function useSeedFromTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      templateId,
      componentId,
    }: {
      templateId: string;
      componentId?: string | null;
    }) => seedFromTemplate(templateId, { componentId }),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

// ─── Files ──────────────────────────────────────────────────────────────────

/** Upload a source document; creates the owning workbench form server-side. */
export function useUploadFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadFile(file),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

export function useFileMeta(fileKey: string | null) {
  return useQuery({
    queryKey: formEngineKeys.fileMeta(fileKey ?? ''),
    queryFn: () => getFileMeta(fileKey as string),
    enabled: fileKey != null && fileKey !== '',
  });
}

export function useDeleteFile() {
  return useMutation({
    mutationFn: (fileKey: string) => deleteFile(fileKey),
  });
}

// ─── Analytics ────────────────────────────────────────────────────────────────

export function useFormAnalytics(formId: string | null) {
  return useQuery({
    queryKey: formEngineKeys.analytics(formId ?? ''),
    queryFn: () => getFormAnalytics(formId as string),
    enabled: formId != null && formId !== '',
  });
}

// ─── Resolve (renderer single round-trip) ───────────────────────────────────

export function useResolveForm(
  formId: string | null,
  opts: { recordId?: string | null; recordModel?: string | null } = {},
) {
  return useQuery({
    queryKey: formEngineKeys.resolve(formId ?? '', opts.recordId),
    queryFn: () => resolveForm(formId as string, opts),
    enabled: formId != null && formId !== '',
  });
}

// ─── Publish ─────────────────────────────────────────────────────────────────

/**
 * Publish the active component's package to the runtime tables.
 *
 * Publishing writes the runtime tables (`form_definition`, catalogs,
 * `translation`) — not the Form Engine authoring tables — so there is no
 * authoring query to invalidate; the `PublishResult` is consumed directly by
 * the caller for its summary panel.
 */
export function usePublishPackage() {
  return useMutation<PublishResult, Error, void>({
    mutationFn: () => publishPackage(),
  });
}

// ─── AI (Phase 8a — synchronous capabilities) ─────────────────────────────────

/**
 * AI capability flags. Editors read this to show/hide/disable AI buttons per
 * the `ai.form-builder-nl` flag — matching how master gated FE AI surfaces.
 */
export function useAICapabilities() {
  return useQuery({
    queryKey: [...formEngineKeys.all, 'ai-capabilities'] as const,
    queryFn: () => getAICapabilities(),
    staleTime: 5 * 60_000,
  });
}

/** Convenience: is the Form Engine AI capability (`ai.form-builder-nl`) on? */
export function useFormEngineAiEnabled(): boolean {
  const { data } = useAICapabilities();
  return data?.capabilities?.['ai.form-builder-nl']?.enabled ?? false;
}

/** Generate a list of field additions from a free-text description (toolbar). */
export function useAiGenerateSchema() {
  return useMutation({
    mutationFn: (input: Parameters<typeof aiGenerateSchema>[0]) =>
      aiGenerateSchema(input),
  });
}

/** Suggest common fields (with confidence) for the current form (toolbar). */
export function useAiSuggestFields() {
  return useMutation({
    mutationFn: (input: Parameters<typeof aiSuggestFields>[0]) =>
      aiSuggestFields(input),
  });
}

/** Improve a single field per an instruction (field-detail header). */
export function useAiImproveField() {
  return useMutation({
    mutationFn: (input: Parameters<typeof aiImproveField>[0]) =>
      aiImproveField(input),
  });
}

/** Generate an XLSForm expression from NL (validation tab). */
export function useAiGenerateExpression() {
  return useMutation({
    mutationFn: (input: Parameters<typeof aiGenerateExpression>[0]) =>
      aiGenerateExpression(input),
  });
}

/** Generate a multilingual constraint error message (validation tab). */
export function useAiGenerateConstraintMessage() {
  return useMutation({
    mutationFn: (input: Parameters<typeof aiGenerateConstraintMessage>[0]) =>
      aiGenerateConstraintMessage(input),
  });
}

/** Translate one string into N languages (catalogs "Translate all"). */
export function useAiTranslateText() {
  return useMutation({
    mutationFn: (input: Parameters<typeof aiTranslateText>[0]) =>
      aiTranslateText(input),
  });
}

/** Review a catalog → editable recommendation + duplicate/missing suggestions. */
export function useAiCatalogReview() {
  return useMutation({
    mutationFn: (catalogId: string) => aiCatalogReview(catalogId),
  });
}
