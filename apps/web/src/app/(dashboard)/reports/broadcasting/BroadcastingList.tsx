'use client';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { ProgressBar } from 'primereact/progressbar';
import { useTranslations } from 'next-intl';

interface Broadcasting {
  id: string;
  name: string;
  templateId: string;
  status: string;
  totalCount: number;
  sentCount: number;
  failedCount: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

const STATUS_SEVERITY: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'secondary'> = {
  pending: 'secondary',
  running: 'info',
  done: 'success',
  failed: 'danger',
  paused: 'warning',
  cancelled: 'danger',
};

async function fetchBroadcasts(): Promise<Broadcasting[]> {
  const res = await fetch('/api/reports/broadcasting');
  if (!res.ok) throw new Error('Failed to load broadcasts');
  return res.json() as Promise<Broadcasting[]>;
}

export default function BroadcastingList() {
  const t = useTranslations('reports.broadcasting');
  const router = useRouter();
  const { data: broadcasts = [], isLoading } = useQuery({
    queryKey: ['report-broadcasts'],
    queryFn: fetchBroadcasts,
  });

  return (
    <DataTable
      value={broadcasts}
      loading={isLoading}
      emptyMessage={t('empty')}
      paginator
      rows={10}
      onRowClick={(e) => router.push(`/reports/broadcasting/${(e.data as Broadcasting).id}`)}
      rowClassName={() => 'cursor-pointer'}
    >
      <Column field="name" header={t('columns.name')} />
      <Column
        field="status"
        header={t('columns.status')}
        body={(row: Broadcasting) => (
          <Tag
            value={t(`status.${row.status}`)}
            severity={STATUS_SEVERITY[row.status] ?? 'secondary'}
          />
        )}
      />
      <Column
        header={t('columns.progress')}
        body={(row: Broadcasting) => {
          const pct = row.totalCount > 0
            ? Math.round(((row.sentCount + row.failedCount) / row.totalCount) * 100)
            : 0;
          return (
            <div className="space-y-1">
              <ProgressBar value={pct} showValue={false} style={{ height: '6px' }} />
              <span className="text-xs text-gray-500">
                {row.sentCount}/{row.totalCount}
                {row.failedCount > 0 && ` (${row.failedCount} failed)`}
              </span>
            </div>
          );
        }}
      />
      <Column
        field="createdAt"
        header={t('columns.started')}
        body={(row: Broadcasting) =>
          row.startedAt ? new Date(row.startedAt).toLocaleString() : '—'
        }
      />
      <Column
        body={(row: Broadcasting) => (
          <Button
            icon="pi pi-eye"
            text
            size="small"
            onClick={(e) => { e.stopPropagation(); router.push(`/reports/broadcasting/${row.id}`); }}
          />
        )}
      />
    </DataTable>
  );
}
