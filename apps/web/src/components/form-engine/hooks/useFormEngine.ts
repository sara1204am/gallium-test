'use client';

// Form Engine — TanStack Query hooks.
//
// All Form Engine UI data flows through these hooks. They wrap the
// `/api/form-engine/*` client module (`@/lib/api/form-engine`). Mutations
// invalidate the relevant query keys so the dashboard / workbench refresh.
// The client module is wired to the live FE-2 / FE-7 Route Handlers.

import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  analyzeWorkbenchForm,
  createComponent,
  deleteWorkbenchForm,
  getComponent,
  getProjectOverview,
  getWorkbenchForm,
  listCatalogs,
  listComponents,
  listServices,
  listWorkbenchForms,
  publishPackage,
  uploadSourceFile,
  type ComponentInput,
  type PublishResult,
  type WorkbenchFormQuery,
} from '@/lib/api/form-engine';

/** Stable query-key roots — keep grouped so invalidation is predictable. */
export const formEngineKeys = {
  all: ['form-engine'] as const,
  project: () => [...formEngineKeys.all, 'project'] as const,
  components: () => [...formEngineKeys.all, 'components'] as const,
  component: (id: string) =>
    [...formEngineKeys.all, 'component', id] as const,
  services: (componentId?: string) =>
    [...formEngineKeys.all, 'services', componentId ?? 'all'] as const,
  catalogs: () => [...formEngineKeys.all, 'catalogs'] as const,
  workbenchForms: (query: WorkbenchFormQuery) =>
    [...formEngineKeys.all, 'workbench-forms', query] as const,
  workbenchForm: (id: string) =>
    [...formEngineKeys.all, 'workbench-form', id] as const,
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
    mutationFn: (input: ComponentInput) => createComponent(input),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: formEngineKeys.components() });
      void qc.invalidateQueries({ queryKey: formEngineKeys.project() });
    },
  });
}

// ─── Services & catalogs ─────────────────────────────────────────────────────

export function useServices(componentId?: string) {
  return useQuery({
    queryKey: formEngineKeys.services(componentId),
    queryFn: () => listServices(componentId),
  });
}

export function useCatalogs(componentId?: string) {
  return useQuery({
    queryKey: formEngineKeys.catalogs(),
    queryFn: () => listCatalogs(componentId),
  });
}

// ─── Workbench forms ─────────────────────────────────────────────────────────

export function useWorkbenchForms(query: WorkbenchFormQuery = {}) {
  return useQuery({
    queryKey: formEngineKeys.workbenchForms(query),
    queryFn: () => listWorkbenchForms(query),
    // Forms move through the ingest pipeline (uploaded → analyzing → ready).
    // The `form-engine:analyze:*` WS events refresh the list, but a missed
    // event (worker restart, network blip, backgrounded tab) would otherwise
    // strand a card in "analyzing" forever. Poll every 3s WHILE any form is
    // analyzing so the UI always reconciles with the real DB status; stops
    // polling once nothing is in flight.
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
    // it is mid-analysis so a dropped WS event never leaves it stuck.
    refetchInterval: (q) => {
      const data = q.state.data as { status?: string } | undefined;
      return data?.status === 'analyzing' ? 3000 : false;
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

export function useUploadSourceFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      file,
      componentId,
      serviceId,
    }: {
      file: File;
      componentId?: string;
      serviceId?: string;
    }) => uploadSourceFile(file, { componentId, serviceId }),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

export function useAnalyzeWorkbenchForm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (formId: string) => analyzeWorkbenchForm(formId),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: [...formEngineKeys.all, 'workbench-forms'],
      });
    },
  });
}

// ─── Publish ─────────────────────────────────────────────────────────────────

/**
 * Publish the active component's package to the runtime tables.
 *
 * Publishing writes the runtime tables (`form_definition`, catalogs,
 * `translation`) — not the Form Engine authoring tables — so there is no
 * Form Engine query to invalidate; the mutation result (`PublishResult`) is
 * consumed directly by the caller for its summary panel.
 */
export function usePublishPackage() {
  return useMutation<PublishResult, Error, void>({
    mutationFn: () => publishPackage(),
  });
}
