'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Toast } from 'primereact/toast';

interface Props {
  bugReportId?: string;
  filters?: Record<string, unknown>;
}

export default function BugReportExportButton({ bugReportId, filters }: Props) {
  const t = useTranslations('adminBugReports');
  const toast = useRef<Toast>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const handleExportCsv = useCallback(async () => {
    setExportingCsv(true);
    try {
      const params = new URLSearchParams();
      params.set('format', 'csv');
      if (bugReportId) params.set('id', bugReportId);
      if (filters) {
        Object.entries(filters).forEach(([k, v]) => {
          if (v !== undefined && v !== '' && v !== null) params.set(k, String(v));
        });
      }

      const res = await fetch(`/api/admin/bug-reports/export?${params}`, {
        credentials: 'include',
      });

      if (!res.ok) throw new Error('Export failed');

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bug-reports-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.current?.show({ severity: 'error', summary: 'Error exportando CSV', life: 5000 });
    } finally {
      setExportingCsv(false);
    }
  }, [bugReportId, filters]);

  const handleExportPdf = useCallback(async () => {
    setExportingPdf(true);
    try {
      const csrf = document.cookie
        .split(';')
        .find((c) => c.trim().startsWith('zn45_csrf='))
        ?.split('=')[1];

      const params = new URLSearchParams();
      params.set('format', 'pdf');
      if (bugReportId) params.set('id', bugReportId);
      if (filters) {
        Object.entries(filters).forEach(([k, v]) => {
          if (v !== undefined && v !== '' && v !== null) params.set(k, String(v));
        });
      }

      const res = await fetch(`/api/admin/bug-reports/export?${params}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
        },
      });

      if (!res.ok) throw new Error('PDF export failed');

      const data = await res.json().catch(() => null);
      const jobId = data?.jobId;

      if (jobId) {
        toast.current?.show({
          severity: 'info',
          summary: t('export.enqueued'),
          life: 3000,
        });

        let attempts = 0;
        const poll = setInterval(async () => {
          try {
            const pollRes = await fetch(`/api/admin/bug-reports/export/${jobId}`, {
              credentials: 'include',
            });
            const pollData = await pollRes.json().catch(() => null);

            if (pollRes.ok && pollData?.downloadUrl) {
              clearInterval(poll);
              window.open(pollData.downloadUrl, '_blank');
            }
          } catch {
            // keep polling
          }
          attempts++;
          if (attempts > 30) clearInterval(poll);
        }, 2000);
      }
    } catch {
      toast.current?.show({ severity: 'error', summary: 'Error exportando PDF', life: 5000 });
    } finally {
      setExportingPdf(false);
    }
  }, [bugReportId, filters, t]);

  return (
    <>
      <Toast ref={toast} />
      <div style={{ display: 'flex', gap: 6 }}>
        <Button
          label={t('export.exportCsv')}
          icon="pi pi-file"
          size="small"
          text
          loading={exportingCsv}
          onClick={handleExportCsv}
        />
        <Button
          label={t('export.exportPdf')}
          icon="pi pi-file-pdf"
          size="small"
          text
          loading={exportingPdf}
          onClick={handleExportPdf}
        />
      </div>
    </>
  );
}
