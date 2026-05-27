import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { BrowserColumn } from '@/components/DataBrowser/types';

export interface BugReportRow {
  id: string;
  title: string;
  description: string;
  steps?: string | null;
  severity: string;
  priority: string;
  status: string;
  pageUrl?: string | null;
  userAgent?: string | null;
  createdAt: string;
  updatedAt: string;
  duplicateOf?: string | null;
  recentActions?: unknown[];
  consoleErrors?: unknown[];
  assignments?: { assigneeEmail: string; assigneeName?: string | null }[];
}

const STATUS_COLORS: Record<string, string> = {
  open: '#3b82f6',
  in_progress: '#d97706',
  resolved: '#16a34a',
  closed: '#6b7280',
  escalated: '#7c3aed',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#3b82f6',
  medium: '#d97706',
  high: '#dc2626',
  critical: '#7c3aed',
};

const SEVERITY_COLORS: Record<string, string> = {
  low: '#16a34a',
  medium: '#d97706',
  high: '#dc2626',
};

export function useBugReportColumns(): BrowserColumn<BugReportRow>[] {
  const t = useTranslations('adminBugReports');

  return useMemo(
    () => [
      {
        key: 'createdAt',
        header: t('columns.createdAt'),
        sortable: true,
        render: (_v, row) => new Date(row.createdAt).toLocaleDateString(),
      },
      {
        key: 'title',
        header: t('columns.title'),
        sortable: true,
        render: (_v, row) => {
          const title = String(row.title ?? '');
          const truncated = title.length > 60 ? title.slice(0, 60) + '\u2026' : title;
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {row.duplicateOf && (
                <span
                  style={{
                    fontSize: 10,
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: '#e0e7ff',
                    color: '#3730a3',
                  }}
                >
                  dup
                </span>
              )}
              <span>{truncated}</span>
            </div>
          );
        },
      },
      {
        key: 'severity',
        header: t('columns.severity'),
        filterable: true,
        filterType: 'select',
        filterOptions: [
          { label: t('severity.low'), value: 'low' },
          { label: t('severity.medium'), value: 'medium' },
          { label: t('severity.high'), value: 'high' },
        ],
        render: (_v, row) => {
          const color = SEVERITY_COLORS[row.severity] ?? '#6b7280';
          return (
            <span
              style={{
                display: 'inline-block',
                padding: '2px 8px',
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 500,
                background: color,
                color: '#fff',
              }}
            >
              {t(`severity.${row.severity}`)}
            </span>
          );
        },
      },
      {
        key: 'priority',
        header: t('columns.priority'),
        filterable: true,
        filterType: 'select',
        filterOptions: [
          { label: t('priority.low'), value: 'low' },
          { label: t('priority.medium'), value: 'medium' },
          { label: t('priority.high'), value: 'high' },
          { label: t('priority.critical'), value: 'critical' },
        ],
        render: (_v, row) => {
          if (!row.priority) return <span>{'\u2014'}</span>;
          const color = PRIORITY_COLORS[row.priority] ?? '#6b7280';
          return (
            <span
              style={{
                display: 'inline-block',
                padding: '2px 8px',
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 500,
                background: color,
                color: '#fff',
              }}
            >
              {t(`priority.${row.priority}`)}
            </span>
          );
        },
      },
      {
        key: 'status',
        header: t('columns.status'),
        filterable: true,
        filterType: 'select',
        filterOptions: [
          { label: t('status.open'), value: 'open' },
          { label: t('status.in_progress'), value: 'in_progress' },
          { label: t('status.resolved'), value: 'resolved' },
          { label: t('status.closed'), value: 'closed' },
          { label: t('status.escalated'), value: 'escalated' },
        ],
        render: (_v, row) => {
          const color = STATUS_COLORS[row.status] ?? '#6b7280';
          return (
            <span
              style={{
                display: 'inline-block',
                padding: '2px 8px',
                borderRadius: 12,
                fontSize: 12,
                fontWeight: 500,
                background: color,
                color: '#fff',
              }}
            >
              {t(`status.${row.status}`)}
            </span>
          );
        },
      },
      {
        key: 'assigneeEmail',
        header: t('columns.assigneeEmail'),
        render: (_v, row) => {
          const a = row.assignments?.[0];
          return a?.assigneeEmail ?? '\u2014';
        },
      },
    ],
    [t],
  );
}
