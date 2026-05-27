'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { Message } from 'primereact/message';
import { getCsrfToken } from '@/lib/api/client';

interface BugReportDuplicateMergeProps {
  bugReportId: string;
  currentDuplicateOf: string | null;
  onUpdated: () => void;
}

export function BugReportDuplicateMerge({
  bugReportId,
  currentDuplicateOf,
  onUpdated,
}: BugReportDuplicateMergeProps) {
  const t = useTranslations('adminBugReports');
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!targetId.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ duplicateOf: targetId.trim(), status: 'closed' }),
      });
      if (!res.ok) throw new Error('http');
      setOpen(false);
      onUpdated();
    } catch {
      setError('error');
    } finally {
      setSubmitting(false);
    }
  };

  const unmark = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ duplicateOf: null }),
      });
      if (!res.ok) throw new Error('http');
      onUpdated();
    } catch {
      setError('error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {currentDuplicateOf ? (
        <Button
          label={t('unmarkDuplicate')}
          icon="pi pi-copy"
          severity="secondary"
          size="small"
          onClick={unmark}
          loading={submitting}
          type="button"
        />
      ) : (
        <Button
          label={t('markDuplicate')}
          icon="pi pi-copy"
          severity="secondary"
          size="small"
          onClick={() => setOpen(true)}
          type="button"
        />
      )}
      <Dialog visible={open} onHide={() => setOpen(false)} header={t('mergeDialogTitle')} modal style={{ width: 420 }}>
        <div className="flex flex-col gap-3">
          <p className="text-sm">{t('mergeDialogInstruction')}</p>
          <InputText value={targetId} onChange={(e) => setTargetId(e.target.value)} />
          {error && <Message severity="error" text={error} />}
          <div className="flex justify-end gap-2">
            <Button label={t('filters.clear')} severity="secondary" onClick={() => setOpen(false)} type="button" />
            <Button
              label={t('mergeDialogConfirm')}
              onClick={submit}
              loading={submitting}
              disabled={submitting || !targetId.trim()}
              type="button"
            />
          </div>
        </div>
      </Dialog>
    </>
  );
}
