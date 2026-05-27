'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { DataTable, type DataTableExpandedRows } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';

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

interface BugReport {
  id: string;
  title: string;
  description: string;
  steps?: string;
  severity: string;
  status: string;
  priority: string | null;
  pageUrl: string | null;
  createdAt: string;
}

export default function MyBugReportsPage() {
  const t = useTranslations('bugReporter');
  const [expandedRows, setExpandedRows] = useState<DataTableExpandedRows>({});

  const { data, isLoading, error } = useQuery<{ reports: BugReport[] }>({
    queryKey: ['user-bug-reports'],
    queryFn: async () => {
      const res = await fetch('/api/user/bug-reports?limit=50', { credentials: 'include' });
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
        <ProgressSpinner style={{ width: 36, height: 36 }} />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 24 }}>
        <Message severity="error" text={t('history.errorLoad')} />
      </div>
    );
  }

  const reports = data?.reports ?? [];

  if (reports.length === 0) {
    return (
      <div style={{ padding: 48, textAlign: 'center' }}>
        <i className="pi pi-info-circle" style={{ fontSize: '2rem', color: 'var(--color-muted)', display: 'block', marginBottom: 12 }} />
        <p style={{ fontSize: 14, color: 'var(--color-muted)', margin: 0 }}>{t('history.empty')}</p>
      </div>
    );
  }

  const rowExpansionTemplate = (row: BugReport) => (
    <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
      <div>
        <span style={{ fontWeight: 500, fontSize: 12, color: 'var(--color-muted)' }}>Description</span>
        <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{row.description}</p>
      </div>
      {row.steps && (
        <div>
          <span style={{ fontWeight: 500, fontSize: 12, color: 'var(--color-muted)' }}>Steps</span>
          <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{row.steps}</p>
        </div>
      )}
      {row.pageUrl && (
        <div>
          <span style={{ fontWeight: 500, fontSize: 12, color: 'var(--color-muted)' }}>Page</span>
          <p style={{ margin: '4px 0 0', fontSize: 11, fontFamily: 'monospace' }}>{row.pageUrl}</p>
        </div>
      )}
    </div>
  );

  return (
    <div>
      <h1 style={{ fontSize: 22, fontWeight: 600, margin: '0 0 4px' }}>{t('history.title')}</h1>
      <p style={{ fontSize: 13, color: 'var(--color-muted)', margin: '0 0 24px' }}>
        {t('history.myReportsDescription', { defaultValue: 'Revisa el estado de los reportes que has enviado.' })}
      </p>
      <DataTable
        value={reports}
        expandedRows={expandedRows}
        onRowToggle={(e) => setExpandedRows(e.data as DataTableExpandedRows)}
        rowExpansionTemplate={rowExpansionTemplate}
        dataKey="id"
        size="small"
        style={{ fontSize: 13 }}
        paginator={reports.length > 25}
        rows={25}
      >
        <Column expander style={{ width: '3rem' }} />
        <Column
          field="title"
          header="Title"
          style={{ minWidth: 200 }}
          body={(row: BugReport) => <span style={{ fontWeight: 500 }}>{row.title}</span>}
        />
        <Column
          field="status"
          header="Status"
          style={{ width: 120 }}
          body={(row: BugReport) => (
            <Tag
              value={row.status}
              style={{ background: STATUS_COLORS[row.status] ?? '#6b7280', color: '#fff', fontSize: 11 }}
            />
          )}
        />
        <Column
          field="severity"
          header="Severity"
          style={{ width: 100 }}
          body={(row: BugReport) => (
            <Tag
              value={row.severity}
              style={{ background: '#6b7280', color: '#fff', fontSize: 11 }}
            />
          )}
        />
        <Column
          field="priority"
          header="Priority"
          style={{ width: 100 }}
          body={(row: BugReport) =>
            row.priority ? (
              <Tag
                value={row.priority}
                style={{ background: PRIORITY_COLORS[row.priority] ?? '#6b7280', color: '#fff', fontSize: 11 }}
              />
            ) : (
              <span style={{ color: 'var(--color-muted)' }}>—</span>
            )
          }
        />
        <Column
          field="createdAt"
          header="Date"
          style={{ width: 150 }}
          body={(row: BugReport) => new Date(row.createdAt).toLocaleDateString()}
        />
      </DataTable>
    </div>
  );
}
