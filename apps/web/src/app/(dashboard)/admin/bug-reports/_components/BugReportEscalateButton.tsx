'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { confirmDialog, ConfirmDialog } from 'primereact/confirmdialog';
import { getCsrfToken } from '@/lib/api/client';

interface BugReportEscalateButtonProps {
  bugReportId: string;
  currentStatus: string;
  onEscalated: () => void;
}

export function BugReportEscalateButton({ bugReportId, currentStatus, onEscalated }: BugReportEscalateButtonProps) {
  const t = useTranslations('adminBugReports');
  const [pending, setPending] = useState(false);

  const canEscalate = currentStatus === 'open' || currentStatus === 'in_progress';
  if (!canEscalate) return null;

  const handleClick = () => {
    confirmDialog({
      header: t('actions.escalateConfirmHeader'),
      message: t('actions.escalateConfirmMessage'),
      acceptLabel: t('actions.escalate'),
      acceptClassName: 'p-button-warning',
      accept: async () => {
        setPending(true);
        try {
          const csrf = getCsrfToken();
          const res = await fetch(`/api/admin/bug-reports/${bugReportId}/status`, {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
            body: JSON.stringify({ status: 'escalated' }),
          });
          if (!res.ok) throw new Error('http');
          onEscalated();
        } finally {
          setPending(false);
        }
      },
    });
  };

  return (
    <>
      <ConfirmDialog />
      <Button
        label={t('escalation.button')}
        icon="pi pi-arrow-up"
        severity="warning"
        size="small"
        onClick={handleClick}
        loading={pending}
        type="button"
      />
    </>
  );
}
