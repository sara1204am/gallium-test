'use client';

// GA10 Task 3 — admin bug-report list (Client Component).
//
// Visual pattern mirrors `/admin/logs/logs-client.tsx`: DataBrowser with
// cursor pagination + filters. Row click opens the detail modal.
import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { DataBrowser } from '@/components/DataBrowser';
import type { BrowserColumn, DataParams, DataPage } from '@/components/DataBrowser/types';
import { ApiError } from '@/lib/api/auth';
import { BugReportDetailModal } from './BugReportDetailModal';

export interface BugReportRow {
  id: string;
  userId: string;
  description: string;
  severity: string;
  status: string;
  priority: string | null;
  duplicateOf: string | null;
  pageUrl: string | null;
  userAgent: string | null;
  answers: unknown;
  consoleErrors?: unknown;
  screenshotKey: string | null;
  recordingKey: string | null;
  recentActions: unknown;
  createdAt: string;
  updatedAt: string;
}

type Priority = 'low' | 'medium' | 'high' | 'critical';

const PRIORITY_COLORS: Record<Priority, { bg: string; fg: string }> = {
  low: { bg: '#e0f2fe', fg: '#075985' },
  medium: { bg: '#fef3c7', fg: '#92400e' },
  high: { bg: '#fed7aa', fg: '#9a3412' },
  critical: { bg: '#fee2e2', fg: '#991b1b' },
};

function PriorityBadge({ priority, label }: { priority: Priority; label: string }) {
  const c = PRIORITY_COLORS[priority];
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        background: c.bg,
        color: c.fg,
      }}
    >
      {label}
    </span>
  );
}

async function callJson<T>(path: string): Promise<T> {
  const res = await fetch(path, { credentials: 'include' });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

export function BugReportsClient() {
  const t = useTranslations('adminBugReports');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const columns: BrowserColumn<BugReportRow>[] = useMemo(
    () => [
      {
        key: 'createdAt',
        header: t('columns.createdAt'),
        width: 160,
        render: (value) =>
          value ? new Date(String(value)).toLocaleString() : '',
      },
      {
        key: 'userId',
        header: t('columns.userId'),
        width: 200,
      },
      {
        key: 'description',
        header: t('columns.description'),
        render: (value, row) => {
          const text = String(value ?? '');
          const truncated = text.length > 80 ? `${text.slice(0, 80)}…` : text;
          if (row.duplicateOf) {
            return (
              <span>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '1px 6px',
                    marginRight: 6,
                    borderRadius: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    background: '#ede9fe',
                    color: '#5b21b6',
                    fontFamily: 'monospace',
                  }}
                  title={row.duplicateOf}
                >
                  {t('duplicateOf', { id: row.duplicateOf.slice(0, 8) })}
                </span>
                {truncated}
              </span>
            );
          }
          return truncated;
        },
      },
      {
        key: 'severity',
        header: t('columns.severity'),
        width: 110,
        filterable: true,
        filterType: 'select',
        filterOptions: [
          { label: t('severity.low'), value: 'low' },
          { label: t('severity.medium'), value: 'medium' },
          { label: t('severity.high'), value: 'high' },
        ],
        render: (value) => {
          const v = String(value ?? '');
          const color =
            v === 'high'
              ? 'var(--color-danger, #b91c1c)'
              : v === 'medium'
              ? 'var(--color-warning, #b45309)'
              : 'var(--color-muted, #6b7280)';
          return <span style={{ color, fontWeight: 600 }}>{t(`severity.${v}` as 'severity.low')}</span>;
        },
      },
      {
        key: 'priority',
        header: t('columns.priority'),
        width: 110,
        filterable: true,
        filterType: 'select',
        filterOptions: [
          { label: t('priority.low'), value: 'low' },
          { label: t('priority.medium'), value: 'medium' },
          { label: t('priority.high'), value: 'high' },
          { label: t('priority.critical'), value: 'critical' },
        ],
        render: (value) => {
          const v = String(value ?? 'medium') as Priority;
          if (!PRIORITY_COLORS[v]) return null;
          return <PriorityBadge priority={v} label={t(`priority.${v}` as 'priority.low')} />;
        },
      },
      {
        key: 'status',
        header: t('columns.status'),
        width: 130,
        filterable: true,
        filterType: 'select',
        filterOptions: [
          { label: t('status.open'), value: 'open' },
          { label: t('status.in_progress'), value: 'in_progress' },
          { label: t('status.resolved'), value: 'resolved' },
          { label: t('status.closed'), value: 'closed' },
        ],
        render: (value) => t(`status.${String(value)}` as 'status.open'),
      },
    ],
    [t],
  );

  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<BugReportRow>> => {
      const qs = new URLSearchParams();
      qs.set('limit', String(params.limit));
      if (params.cursor) qs.set('cursor', params.cursor);
      if (params.filters.status) qs.set('status', String(params.filters.status));
      if (params.filters.severity) qs.set('severity', String(params.filters.severity));
      if (params.filters.priority) qs.set('priority', String(params.filters.priority));
      if (params.filters.userId) qs.set('userId', String(params.filters.userId));
      if (params.filters.from) qs.set('from', String(params.filters.from));
      if (params.filters.to) qs.set('to', String(params.filters.to));
      const data = await callJson<{ rows: BugReportRow[]; nextCursor: string | null }>(
        `/api/admin/bug-reports?${qs.toString()}`,
      );
      return { rows: data.rows, nextCursor: data.nextCursor ?? undefined };
    },
    [],
  );

  return (
    <>
      <DataBrowser<BugReportRow>
        moduleId="bug-reports"
        columns={columns}
        fetchData={fetchData}
        viewModes={['table']}
        exportFilename="bug-reports"
        onRowClick={(row) => setSelectedId(row.id)}
      />
      {selectedId && (
        <BugReportDetailModal
          id={selectedId}
          onClose={() => setSelectedId(null)}
        />
      )}
    </>
  );
}
