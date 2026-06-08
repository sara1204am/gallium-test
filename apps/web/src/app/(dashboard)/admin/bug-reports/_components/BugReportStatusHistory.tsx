'use client';

import { useEffect, useMemo, useState } from 'react';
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

interface AssignmentRow {
  assigneeEmail: string;
  assigneeName: string | null;
  assignedAt: string;
}

interface BugReportStatusHistoryProps {
  bugReportId: string;
  history?: HistoryRow[];
  assignments?: AssignmentRow[];
}

type TimelineEntry =
  | { kind: 'status'; id: string; createdAt: string; fromStatus: string; toStatus: string; firstName: string | null; lastName: string | null }
  | { kind: 'assignment'; id: string; createdAt: string; assigneeEmail: string; assigneeName: string | null };

export function BugReportStatusHistory({ bugReportId, history: initial, assignments = [] }: BugReportStatusHistoryProps) {
  const t = useTranslations('adminBugReports');
  const tStatus = useTranslations('adminBugReports.status');
  const [rows, setRows] = useState<HistoryRow[] | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);

  const translateStatus = (s: string) => {
    if (!s) return '—';
    try {
      return tStatus(s);
    } catch {
      return s;
    }
  };

  useEffect(() => {
    if (initial !== undefined) {
      setRows(initial);
      return;
    }
    fetch(`/api/admin/bug-reports/${bugReportId}`, { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((d: { history?: HistoryRow[] }) => setRows(d.history ?? []))
      .catch(() => setError('error'));
  }, [bugReportId, initial]);

  const entries = useMemo<TimelineEntry[]>(() => {
    const statusEntries: TimelineEntry[] = (rows ?? []).map((r) => ({
      kind: 'status',
      id: r.id,
      createdAt: r.createdAt,
      fromStatus: r.fromStatus,
      toStatus: r.toStatus,
      firstName: r.firstName,
      lastName: r.lastName,
    }));
    const assignmentEntries: TimelineEntry[] = assignments.map((a, i) => ({
      kind: 'assignment',
      id: `assign-${i}-${a.assignedAt}`,
      createdAt: a.assignedAt,
      assigneeEmail: a.assigneeEmail,
      assigneeName: a.assigneeName,
    }));
    return [...statusEntries, ...assignmentEntries].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [rows, assignments]);

  if (rows === null && !error) {
    return <ProgressSpinner style={{ width: 24, height: 24 }} />;
  }
  if (error) return <Message severity="error" text={t('history.empty')} />;
  if (entries.length === 0) return <p className="text-sm text-color-secondary">{t('history.empty')}</p>;

  return (
    <Timeline
      value={entries}
      content={(entry: TimelineEntry) => {
        if (entry.kind === 'status') {
          return (
            <div className="flex flex-col gap-1">
              <p className="text-sm">
                {t('history.changed')} <Tag value={translateStatus(entry.fromStatus)} className="mx-1" />{' '}
                {t('history.to')} <Tag value={translateStatus(entry.toStatus)} className="mx-1" />
              </p>
              <p className="text-xs text-color-secondary">
                {new Date(entry.createdAt).toLocaleString()} • {t('history.by')}{' '}
                {[entry.firstName, entry.lastName].filter(Boolean).join(' ') || '—'}
              </p>
            </div>
          );
        }
        return (
          <div className="flex flex-col gap-1">
            <p className="text-sm">
              <i className="pi pi-user-plus mr-1" aria-hidden />
              {t('history.assigned')}{' '}
              <strong>{entry.assigneeName ?? entry.assigneeEmail}</strong>
              {entry.assigneeName && (
                <span className="text-color-secondary"> ({entry.assigneeEmail})</span>
              )}
            </p>
            <p className="text-xs text-color-secondary">
              {new Date(entry.createdAt).toLocaleString()}
            </p>
          </div>
        );
      }}
    />
  );
}
