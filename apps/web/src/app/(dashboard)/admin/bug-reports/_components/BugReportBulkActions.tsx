'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { Toast } from 'primereact/toast';
import { useRef } from 'react';
import type { BugReportStatus } from '@ga10/shared';
import { getCsrfToken } from '@/lib/api/client';

interface BugReportBulkActionsProps {
  selectedIds: string[];
  onClear: () => void;
  onCompleted: () => void;
}

const STATUS_OPTIONS: BugReportStatus[] = ['open', 'in_progress', 'resolved', 'closed', 'escalated'];

export function BugReportBulkActions({ selectedIds, onClear, onCompleted }: BugReportBulkActionsProps) {
  const t = useTranslations('adminBugReports');
  const tStatus = useTranslations('adminBugReports.status');
  const toastRef = useRef<Toast>(null);
  const [status, setStatus] = useState<BugReportStatus | null>(null);
  const [pending, setPending] = useState(false);

  if (selectedIds.length === 0) return null;

  const apply = async () => {
    if (!status) return;
    setPending(true);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/admin/bug-reports/batch`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ ids: selectedIds, status }),
      });
      if (!res.ok) throw new Error('http');
      toastRef.current?.show({ severity: 'success', summary: t('toast.statusUpdated', { status: tStatus(status) }) });
      onCompleted();
    } catch {
      toastRef.current?.show({ severity: 'error', summary: t('toast.statusError') });
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="sticky top-0 z-30 flex items-center gap-2 bg-surface-0 border border-surface-200 rounded p-2 shadow-sm">
      <Toast ref={toastRef} />
      <span className="text-sm font-medium">{t('bulk.selected', { count: selectedIds.length })}</span>
      <Dropdown
        value={status}
        options={STATUS_OPTIONS.map((s) => ({ label: tStatus(s), value: s }))}
        placeholder={t('bulk.changeStatus')}
        onChange={(e) => setStatus(e.value as BugReportStatus)}
      />
      <Button label={t('filters.apply')} size="small" onClick={apply} loading={pending} disabled={!status || pending} />
      <Button label={t('bulk.deselectAll')} size="small" severity="secondary" text onClick={onClear} />
    </div>
  );
}
