'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getQualityReport } from '@/lib/api/admin-import';
import { importKeys } from './useImportWizard';

export function useImportQuality(batchId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => (batchId ? getQualityReport(batchId) : Promise.reject(new Error('batchId required'))),
    onSuccess: (data) => {
      if (batchId) qc.setQueryData([...importKeys.batch(batchId), 'quality'], data);
    },
  });
}
