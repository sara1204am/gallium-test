'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { Dropdown } from 'primereact/dropdown';
import { Message } from 'primereact/message';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Tag } from 'primereact/tag';
import { getCsrfToken } from '@/lib/api/client';

interface BugCandidate {
  id: string;
  title: string;
  status: string;
  severity: string;
  createdAt: string;
}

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
  const tStatus = useTranslations('adminBugReports.status');
  const [open, setOpen] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<BugCandidate[] | null>(null);

  useEffect(() => {
    if (!open || candidates !== null) return;
    fetch('/api/admin/bug-reports?limit=100', { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error('http');
        const body = (await r.json()) as { items: BugCandidate[] };
        // exclude the current bug from the list
        setCandidates(body.items.filter((b) => b.id !== bugReportId));
      })
      .catch(() => setError(t('mergeDialogLoadError')));
  }, [open, candidates, bugReportId, t]);

  const dropdownOptions = useMemo(
    () =>
      (candidates ?? []).map((b) => ({
        label: b.title,
        value: b.id,
        meta: b,
      })),
    [candidates],
  );

  const submit = async () => {
    if (!targetId) return;
    setSubmitting(true);
    setError(null);
    try {
      const csrf = getCsrfToken();
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ duplicateOf: targetId, status: 'closed' }),
      });
      if (!res.ok) throw new Error('http');
      setOpen(false);
      setTargetId(null);
      onUpdated();
    } catch {
      setError(t('mergeDialogError'));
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
      setError(t('mergeDialogError'));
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
      <AppDialog
        visible={open}
        onHide={() => {
          setOpen(false);
          setTargetId(null);
          setError(null);
        }}
        header={t('mergeDialogTitle')}
        className="bug-reporter-panel"
        modal
        style={{ width: 'min(540px, 95vw)' }}
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm">{t('mergeDialogInstruction')}</p>
          {candidates === null && !error && (
            <div className="flex justify-center py-4">
              <ProgressSpinner style={{ width: 28, height: 28 }} />
            </div>
          )}
          {candidates !== null && candidates.length === 0 && (
            <Message severity="info" text={t('mergeDialogNoCandidates')} />
          )}
          {candidates && candidates.length > 0 && (
            <Dropdown
              value={targetId}
              options={dropdownOptions}
              onChange={(e) => setTargetId(e.value)}
              filter
              filterBy="label"
              placeholder={t('mergeDialogPlaceholder')}
              className="w-full"
              itemTemplate={(opt: { label: string; value: string; meta: BugCandidate }) => (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-mono text-color-secondary shrink-0">
                    #{opt.meta.id.slice(0, 8)}
                  </span>
                  <span className="text-sm truncate flex-1">{opt.meta.title}</span>
                  <Tag value={tStatus(opt.meta.status)} className="shrink-0" />
                </div>
              )}
              valueTemplate={(opt: { label: string; value: string; meta: BugCandidate } | null) =>
                opt ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-mono text-color-secondary shrink-0">
                      #{opt.meta.id.slice(0, 8)}
                    </span>
                    <span className="text-sm truncate">{opt.meta.title}</span>
                  </div>
                ) : (
                  <span className="text-color-secondary">{t('mergeDialogPlaceholder')}</span>
                )
              }
            />
          )}
          {error && <Message severity="error" text={error} />}
          <div className="flex justify-end gap-2">
            <Button
              label={t('filters.clear')}
              severity="secondary"
              size="small"
              onClick={() => {
                setOpen(false);
                setTargetId(null);
              }}
              type="button"
            />
            <Button
              label={t('mergeDialogConfirm')}
              icon="pi pi-check"
              size="small"
              onClick={submit}
              loading={submitting}
              disabled={submitting || !targetId}
              type="button"
            />
          </div>
        </div>
      </AppDialog>
    </>
  );
}
