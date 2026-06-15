'use client';

import { useEffect, useMemo } from 'react';
import { DataBrowser } from '@/components/DataBrowser';
import { makeFetchData } from '@/components/DataBrowser/createFetchData';
import { listAuditLogs, type AuditLogRow } from '@/lib/api/logs';
import { useBugReporterStore } from '@/store/bug-reporter.store';
import { AUDIT_ACCESS_COLUMNS } from './_browser-schema';

export function AuditListClient() {
  // Server-side list: sort, simple filters, and advanced FilterBuilder groups
  // (serialized to `filter`) are all resolved by the backend toolkit.
  const fetchData = useMemo(
    () => makeFetchData<AuditLogRow>((opts) => listAuditLogs(opts as Parameters<typeof listAuditLogs>[0])),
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
      serverFilter
      exportFilename="audit-log"
      viewModes={['table']}
      syncUrl
    />
  );
}
