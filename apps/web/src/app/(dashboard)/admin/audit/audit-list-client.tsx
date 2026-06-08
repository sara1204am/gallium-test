'use client';

import { useCallback, useEffect } from 'react';
import { DataBrowser } from '@/components/DataBrowser';
import { listAuditLogs, type AuditLogRow } from '@/lib/api/logs';
import type { DataParams, DataPage } from '@/components/DataBrowser/types';
import { useBugReporterStore } from '@/store/bug-reporter.store';
import { AUDIT_ACCESS_COLUMNS } from './_browser-schema';

export function AuditListClient() {
  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<AuditLogRow>> => {
      const result = await listAuditLogs({
        cursor: params.cursor,
        limit: params.limit,
        userId: params.filters.userId as string | undefined,
        logType: params.filters.logType as string | undefined,
        from: params.filters.from as string | undefined,
        to: params.filters.to as string | undefined,
      });
      return { rows: result.rows, nextCursor: result.nextCursor ?? undefined };
    },
    [],
  );

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const target = e.target as HTMLElement;
      const btn = target.closest('.bug-reporter-audit-btn');
      if (!btn) return;

      const auditType = btn.getAttribute('data-audit-type') ?? '';
      const detailRaw = btn.getAttribute('data-audit-detail');
      let detailStr = '';
      if (detailRaw) {
        try {
          const detail = JSON.parse(detailRaw);
          detailStr = Object.entries(detail)
            .map(([k, v]) => `${k}: ${v}`)
            .join('\n');
        } catch { /* ignore */ }
      }

      useBugReporterStore.getState().setPrefillData({
        title: `Error en ${auditType}`,
        description: '',
        steps: detailStr || `Audit event: ${auditType}`,
        severity: 'medium',
      });
      useBugReporterStore.getState().setPanelOpen(true);
      useBugReporterStore.getState().setCurrentStep(0);
    }

    document.addEventListener('click', handleClick);
    return () => document.removeEventListener('click', handleClick);
  }, []);

  return (
    <DataBrowser<AuditLogRow>
      moduleId="audit-access"
      columns={AUDIT_ACCESS_COLUMNS}
      fetchData={fetchData}
      exportFilename="audit-log"
      viewModes={['table']}
      syncUrl
    />
  );
}
