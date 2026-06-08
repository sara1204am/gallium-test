'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { explainErrors } from '@/lib/api/admin-import';
import { importKeys } from './useImportWizard';

export function useImportErrorExplainer(batchId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => (batchId ? explainErrors(batchId) : Promise.reject(new Error('batchId required'))),
    onSuccess: (data) => {
      if (batchId) qc.setQueryData([...importKeys.batch(batchId), 'explain'], data);
    },
  });
}
