'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { useToast } from '@/context/ToastContext';
import { getCsrfToken } from '@/lib/api/client';

interface BugReportExportButtonProps {
  bugReportId: string;
}

interface JobResult {
  url?: string;
  expiresAt?: string;
}

interface JobStatus {
  status: 'pending' | 'running' | 'done' | 'failed';
  progress?: number;
  result?: JobResult;
  error?: string;
}

export function BugReportExportButton({ bugReportId }: BugReportExportButtonProps) {
  const t = useTranslations('adminBugReports.export');
  const toast = useToast();
  const [pending, setPending] = useState(false);

  const start = async () => {
    setPending(true);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}/export`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: csrf ? { 'x-csrf-token': csrf } : {},
      });
      if (!res.ok) throw new Error('http');
      const body = (await res.json()) as { jobId: string };
      toast.info('', t('generating'));
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const sr = await fetch(`/api/admin/bug-reports/jobs/${body.jobId}?queue=bug-report-pdf`, {
          credentials: 'same-origin',
        });
        if (!sr.ok) continue;
        const st = (await sr.json()) as JobStatus;
        if (st.status === 'done' && st.result?.url) {
          toast.success('', t('ready'));
          window.open(st.result.url, '_blank', 'noopener,noreferrer');
          return;
        }
        if (st.status === 'failed') {
          toast.error('', t('error'));
          return;
        }
      }
      toast.warn('', t('error'));
    } catch {
      toast.error('', t('error'));
    } finally {
      setPending(false);
    }
  };

  return (
    <Button
      label={t('pdfIndividual')}
      icon="pi pi-file-pdf"
      severity="secondary"
      size="small"
      onClick={start}
      loading={pending}
      type="button"
    />
  );
}
