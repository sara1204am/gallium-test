'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Timeline } from 'primereact/timeline';
import { Tag } from 'primereact/tag';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';

interface HistoryRow {
  id: string;
  fromStatus: string;
  toStatus: string;
  createdAt: string;
  firstName: string | null;
  lastName: string | null;
}

interface BugReportStatusHistoryProps {
  bugReportId: string;
  history?: HistoryRow[];
}

export function BugReportStatusHistory({ bugReportId, history: initial }: BugReportStatusHistoryProps) {
  const t = useTranslations('adminBugReports');
  const [rows, setRows] = useState<HistoryRow[] | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initial !== undefined) return;
    fetch(`/api/admin/bug-reports/${bugReportId}`, { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d: { history?: HistoryRow[] }) => setRows(d.history ?? []))
      .catch(() => setError('error'));
  }, [bugReportId, initial]);

  if (rows === null && !error) {
    return <ProgressSpinner style={{ width: 24, height: 24 }} />;
  }
  if (error) return <Message severity="error" text={t('history.empty')} />;
  if (rows && rows.length === 0) return <p className="text-sm text-color-secondary">{t('history.empty')}</p>;
  return (
    <Timeline
      value={rows!}
      content={(row) => (
        <div className="flex flex-col gap-1">
          <p className="text-sm">
            {t('history.changed')} <Tag value={row.fromStatus || '—'} className="mx-1" /> {t('history.to')}{' '}
            <Tag value={row.toStatus} className="mx-1" />
          </p>
          <p className="text-xs text-color-secondary">
            {new Date(row.createdAt).toLocaleString()} • {t('history.by')}{' '}
            {[row.firstName, row.lastName].filter(Boolean).join(' ') || '—'}
          </p>
        </div>
      )}
    />
  );
}
