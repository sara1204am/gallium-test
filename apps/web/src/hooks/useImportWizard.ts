'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  confirmBatch,
  explainErrors,
  getBatch,
  getBatchDiff,
  getQualityReport,
  listBatches,
  listTables,
  rollbackBatch,
  uploadBatch,
  validateBatch,
  type ConfirmBatchInput,
  type HistoryFilters,
  type UploadBatchInput,
  type UploadBatchResult,
} from '@/lib/api/admin-import';

export const importKeys = {
  all: ['admin-import'] as const,
  tables: () => [...importKeys.all, 'tables'] as const,
  batch: (id: string) => [...importKeys.all, 'batch', id] as const,
  batchDiff: (id: string) => [...importKeys.all, 'batch', id, 'diff'] as const,
  history: (filters: HistoryFilters) => [...importKeys.all, 'history', filters] as const,
  templates: (entityType?: string) => [...importKeys.all, 'templates', entityType ?? 'all'] as const,
  validate: (id: string) => [...importKeys.all, 'validate', id] as const,
  execute: (id: string) => [...importKeys.all, 'execute', id] as const,
  aiUsage: (days: number) => [...importKeys.all, 'ai-usage', days] as const,
};

export function useImportTables(enabled = true) {
  return useQuery({
    queryKey: importKeys.tables(),
    queryFn: () => listTables(),
    enabled,
    staleTime: 60_000,
  });
}

export function useImportUpload() {
  const qc = useQueryClient();
  return useMutation<UploadBatchResult, Error, UploadBatchInput>({
    mutationFn: (input) => uploadBatch(input),
    onSuccess: (data) => {
      qc.setQueryData(importKeys.batch(data.batchId), (prev: unknown) => prev ?? { batch: { id: data.batchId, entityType: data.entityType } });
    },
  });
}

export function useImportValidate(batchId: string | null) {
  return useMutation({
    mutationFn: () => (batchId ? validateBatch(batchId) : Promise.reject(new Error('batchId required'))),
  });
}

export function useImportConfirm(batchId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ConfirmBatchInput) => {
      if (!batchId) return Promise.reject(new Error('batchId required'));
      return confirmBatch(batchId, input);
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: importKeys.batch(data.batchId) });
      qc.invalidateQueries({ queryKey: [...importKeys.all, 'history'] });
    },
  });
}

export function useImportRollback(batchId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => (batchId ? rollbackBatch(batchId) : Promise.reject(new Error('batchId required'))),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: importKeys.batch(data.batchId) });
      qc.invalidateQueries({ queryKey: [...importKeys.all, 'history'] });
    },
  });
}

export function useImportBatch(batchId: string | null, opts: { include?: 'rows'; level?: 'PARENT' | 'CHILD' } = {}) {
  return useQuery({
    queryKey: batchId ? [...importKeys.batch(batchId), opts] : importKeys.batch('none'),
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

export function useImportBatchDiff(batchId: string | null, opts: { recompute?: boolean } = {}) {
  return useQuery({
    queryKey: batchId ? importKeys.batchDiff(batchId) : importKeys.batchDiff('none'),
    queryFn: () => (batchId ? getBatchDiff(batchId, opts) : Promise.reject(new Error('batchId required'))),
    enabled: !!batchId,
  });
}

export function useImportHistory(filters: HistoryFilters) {
  return useQuery({
    queryKey: importKeys.history(filters),
    queryFn: () => listBatches(filters),
    placeholderData: (prev) => prev,
  });
}
