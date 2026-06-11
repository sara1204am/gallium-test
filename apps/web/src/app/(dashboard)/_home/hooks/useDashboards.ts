'use client';

// Dashboard list query + the CRUD mutations that mutate the collection
// (create / delete / duplicate / reorder). All read and invalidate the single
// `['dashboards']` query; reorder is applied optimistically so the rail reflows
// instantly. The single-dashboard layout/autosave lives in useDashboard.ts.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  createDashboard,
  deleteDashboard,
  duplicateDashboard,
  listDashboards,
  reorderDashboards,
  type CreateDashboardInput,
  type DashboardDTO,
} from '@/lib/api/dashboard';

/** Centralized query keys for the dashboard collection + single dashboards. */
export const dashboardKeys = {
  all: ['dashboards'] as const,
  list: () => ['dashboards'] as const,
  detail: (id: string) => ['dashboard', id] as const,
};

export function useDashboards(): UseQueryResult<DashboardDTO[]> {
  return useQuery({
    queryKey: dashboardKeys.list(),
    queryFn: listDashboards,
  });
}

export function useCreateDashboard(): UseMutationResult<DashboardDTO, Error, CreateDashboardInput> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateDashboardInput) => createDashboard(input),
    onSuccess: (created) => {
      // Seed the freshly-created dashboard's detail cache and refresh the list.
      qc.setQueryData(dashboardKeys.detail(created.id), created);
      void qc.invalidateQueries({ queryKey: dashboardKeys.list() });
    },
  });
}

export function useDeleteDashboard(): UseMutationResult<void, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteDashboard(id),
    onSuccess: (_void, id) => {
      qc.removeQueries({ queryKey: dashboardKeys.detail(id) });
      void qc.invalidateQueries({ queryKey: dashboardKeys.list() });
    },
  });
}

export function useDuplicateDashboard(): UseMutationResult<DashboardDTO, Error, string> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => duplicateDashboard(id),
    onSuccess: (created) => {
      qc.setQueryData(dashboardKeys.detail(created.id), created);
      void qc.invalidateQueries({ queryKey: dashboardKeys.list() });
    },
  });
}

interface ReorderContext {
  previous: DashboardDTO[] | undefined;
}

export function useReorderDashboards(): UseMutationResult<void, Error, string[], ReorderContext> {
  const qc = useQueryClient();
  return useMutation<void, Error, string[], ReorderContext>({
    mutationFn: (orderedIds: string[]) => reorderDashboards(orderedIds),
    // Optimistic reflow: reorder the cached list to the new order immediately.
    onMutate: async (orderedIds) => {
      await qc.cancelQueries({ queryKey: dashboardKeys.list() });
      const previous = qc.getQueryData<DashboardDTO[]>(dashboardKeys.list());
      if (previous) {
        const byId = new Map(previous.map((d) => [d.id, d]));
        const next = orderedIds
          .map((id, index) => {
            const d = byId.get(id);
            return d ? { ...d, sortOrder: index } : undefined;
          })
          .filter((d): d is DashboardDTO => d !== undefined);
        qc.setQueryData(dashboardKeys.list(), next);
      }
      return { previous };
    },
    onError: (_err, _ids, context) => {
      if (context?.previous) qc.setQueryData(dashboardKeys.list(), context.previous);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: dashboardKeys.list() });
    },
  });
}
