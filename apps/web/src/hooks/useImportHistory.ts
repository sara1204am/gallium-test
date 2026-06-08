'use client';

import { useQuery } from '@tanstack/react-query';
import { getBatch, listBatches, type HistoryFilters } from '@/lib/api/admin-import';
import { importKeys } from './useImportWizard';

export function useImportHistoryList(filters: HistoryFilters) {
  return useQuery({
    queryKey: importKeys.history(filters),
    queryFn: () => listBatches(filters),
    placeholderData: (prev) => prev,
  });
}

export function useImportBatchDetail(batchId: string | null, opts: { include?: 'rows'; level?: 'PARENT' | 'CHILD' } = {}) {
  return useQuery({
    queryKey: batchId ? [...importKeys.batch(batchId), 'detail', opts] : importKeys.batch('none'),
    queryFn: () => (batchId ? getBatch(batchId, opts) : Promise.reject(new Error('batchId required'))),
    enabled: !!batchId,
    refetchInterval: (q) => {
      const data = q.state.data as { batch?: { status?: string } } | undefined;
      const status = data?.batch?.status;
      if (status === 'DONE' || status === 'FAILED' || status === 'ROLLED_BACK') return false;
      return 5_000;
    },
  });
}
