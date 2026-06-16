'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { DataTable, type DataTableFilterMeta } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { ProgressBar } from 'primereact/progressbar';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { FilterMatchMode } from 'primereact/api';
import { useTranslations } from 'next-intl';
import { ReportsTableShell } from '@/components/reports/ReportsTableShell';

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
  const tRoot = useTranslations('reports');
  const router = useRouter();
  const { data: broadcasts = [], isLoading } = useQuery({
    queryKey: ['report-broadcasts'],
    queryFn: fetchBroadcasts,
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [filters, setFilters] = useState<DataTableFilterMeta>({
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
  });
  const STATUS_OPTIONS = ['pending', 'running', 'done', 'failed', 'paused', 'cancelled'].map((s) => ({
    label: t(`status.${s}`),
    value: s,
  }));
  const rows = statusFilter ? broadcasts.filter((b) => b.status === statusFilter) : broadcasts;
  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <InputText
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setFilters({ global: { value: e.target.value, matchMode: FilterMatchMode.CONTAINS } });
        }}
        placeholder={tRoot('searchPlaceholder')}
        className="p-inputtext-sm"
        style={{ width: 260 }}
      />
      <Dropdown
        value={statusFilter}
        options={STATUS_OPTIONS}
        onChange={(e) => setStatusFilter(e.value ?? null)}
        placeholder={t('columns.status')}
        showClear
        className="p-inputtext-sm"
      />
    </div>
  );

  return (
    <ReportsTableShell>
    <DataTable
      value={rows}
      dataKey="id"
      loading={isLoading}
      emptyMessage={t('empty')}
      paginator
      rows={10}
      size="small"
      rowHover
      removableSort
      filters={filters}
      globalFilterFields={['name', 'status']}
      header={header}
      onRowClick={(e) => router.push(`/reports/broadcasting/${(e.data as Broadcasting).id}`)}
      rowClassName={() => 'cursor-pointer'}
    >
      <Column field="name" header={t('columns.name')} sortable />
      <Column
        field="status"
        header={t('columns.status')}
        sortable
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
              <span className="text-xs text-[var(--color-muted)]">
                {row.sentCount}/{row.totalCount}
                {row.failedCount > 0 && ` ${t('progress.failedSuffix', { count: row.failedCount })}`}
              </span>
            </div>
          );
        }}
      />
      <Column
        field="createdAt"
        header={t('columns.started')}
        sortable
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
    </ReportsTableShell>
  );
}
