'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Panel } from 'primereact/panel';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';

interface UserBugRow {
  id: string;
  title: string;
  description: string;
  steps: string | null;
  status: string;
  severity: string;
  priority: string | null;
  pageUrl: string | null;
  createdAt: string;
}

export function UserBugReportsClient() {
  const t = useTranslations('bugReporter.history');
  const tStatus = useTranslations('adminBugReports.status');
  const [rows, setRows] = useState<UserBugRow[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch('/api/user/bug-reports?limit=50', { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error('http');
        const body = (await r.json()) as { items: UserBugRow[] };
        setRows(body.items);
      })
      .catch(() => setError(true));
  }, []);

  if (rows === null && !error) return <ProgressSpinner style={{ width: 40, height: 40 }} />;
  if (error) return <Message severity="error" text={t('errorLoad')} />;
  if (rows && rows.length === 0) return <Message severity="info" text={t('empty')} />;

  return (
    <DataTable
      value={rows ?? []}
      rowExpansionTemplate={(row) => (
        <Panel header={row.title} className="p-3">
          <p className="text-sm whitespace-pre-wrap">{row.description}</p>
          {row.steps && (
            <pre className="text-xs bg-surface-50 p-2 rounded mt-2 whitespace-pre-wrap">{row.steps}</pre>
          )}
          {row.pageUrl && <p className="text-xs text-color-secondary mt-2">{row.pageUrl}</p>}
        </Panel>
      )}
      dataKey="id"
      expandedRows={undefined}
      onRowToggle={() => undefined}
      sortField="createdAt"
      sortOrder={-1}
    >
      <Column expander style={{ width: '3rem' }} />
      <Column field="title" header="Title" />
      <Column field="createdAt" header="Date" body={(r) => new Date(r.createdAt).toLocaleString()} />
      <Column field="status" header="Status" body={(r) => <Tag value={tStatus(r.status)} />} />
      <Column field="priority" header="Priority" body={(r) => (r.priority ? <Tag value={r.priority} severity="info" /> : '—')} />
    </DataTable>
  );
}
