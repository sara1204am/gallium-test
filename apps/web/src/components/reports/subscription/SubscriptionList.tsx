'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DataTable, type DataTableFilterMeta } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Button } from 'primereact/button';
import { Tag } from 'primereact/tag';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { FilterMatchMode } from 'primereact/api';
import { useTranslations } from 'next-intl';
import { ReportsTableShell } from '@/components/reports/ReportsTableShell';
import { useToast } from '@/context/ToastContext';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { DeleteConfirmDialog } from '@/components/DeleteConfirmDialog';

interface Subscription {
  id: string;
  name: string;
  templateId: string;
  cronExpr: string;
  timezone: string;
  status: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
}

async function fetchSubscriptions(): Promise<Subscription[]> {
  const res = await fetch('/api/reports/subscriptions');
  if (!res.ok) throw new Error('Failed to load subscriptions');
  return res.json() as Promise<Subscription[]>;
}

// The PATCH/DELETE routes are CSRF-protected (double-submit cookie). Read the
// ga10_csrf cookie and echo it back, same as the create flow does.
function csrfHeader(): Record<string, string> {
  const csrf = typeof document !== 'undefined'
    ? document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('ga10_csrf='))?.split('=')[1]
    : undefined;
  return csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {};
}

async function patchSubscription(id: string, status: 'ACTIVE' | 'PAUSED'): Promise<void> {
  const res = await fetch(`/api/reports/subscriptions/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...csrfHeader() },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error('Failed to update subscription');
}

async function deleteSubscription(id: string): Promise<void> {
  const res = await fetch(`/api/reports/subscriptions/${id}`, {
    method: 'DELETE',
    headers: csrfHeader(),
  });
  if (!res.ok) throw new Error('Failed to delete subscription');
}

const STATUS_SEVERITY: Record<string, 'success' | 'warning' | 'danger' | 'secondary'> = {
  ACTIVE: 'success',
  PAUSED: 'warning',
  EXPIRED: 'danger',
};

export default function SubscriptionList() {
  const t = useTranslations('reports.subscriptions');
  const tRoot = useTranslations('reports');
  const qc = useQueryClient();
  const toast = useToast();
  const { confirmation, showConfirm, handleConfirm, handleCancel } = useConfirmDelete();
  const { data: subs = [], isLoading } = useQuery({
    queryKey: ['report-subscriptions'],
    queryFn: fetchSubscriptions,
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [filters, setFilters] = useState<DataTableFilterMeta>({
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
  });
  const STATUS_OPTIONS = [
    { label: t('status.active'), value: 'ACTIVE' },
    { label: t('status.paused'), value: 'PAUSED' },
    { label: t('status.expired'), value: 'EXPIRED' },
  ];
  const rows = statusFilter ? subs.filter((s) => s.status === statusFilter) : subs;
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

  const patchMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACTIVE' | 'PAUSED' }) =>
      patchSubscription(id, status),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['report-subscriptions'] });
      toast.success(vars.status === 'ACTIVE' ? t('toastResumed') : t('toastPaused'));
    },
    onError: () => toast.error(t('toastError')),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSubscription,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['report-subscriptions'] });
      toast.success(t('toastDeleted'));
    },
    onError: () => toast.error(t('toastError')),
  });

  return (
    <>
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
      globalFilterFields={['name', 'cronExpr', 'timezone', 'status']}
      header={header}
    >
      <Column field="name" header={t('columns.name')} sortable />
      <Column field="cronExpr" header={t('columns.schedule')} className="font-mono text-xs" sortable />
      <Column field="timezone" header="TZ" className="text-xs" sortable />
      <Column
        field="status"
        header={t('columns.status')}
        sortable
        body={(row: Subscription) => (
          <Tag
            value={t(`status.${row.status.toLowerCase()}`)}
            severity={STATUS_SEVERITY[row.status] ?? 'secondary'}
          />
        )}
      />
      <Column
        field="lastRunAt"
        header={t('columns.lastRun')}
        sortable
        body={(row: Subscription) =>
          row.lastRunAt ? new Date(row.lastRunAt).toLocaleString() : 'â€”'
        }
      />
      <Column
        header={t('columns.actions')}
        body={(row: Subscription) => (
          <div className="flex gap-2">
            {row.status === 'ACTIVE' ? (
              <Button
                label={t('actions.pause')}
                icon="pi pi-pause"
                severity="warning"
                text
                size="small"
                loading={patchMutation.isPending}
                onClick={() => patchMutation.mutate({ id: row.id, status: 'PAUSED' })}
              />
            ) : (
              <Button
                label={t('actions.resume')}
                icon="pi pi-play"
                severity="success"
                text
                size="small"
                loading={patchMutation.isPending}
                onClick={() => patchMutation.mutate({ id: row.id, status: 'ACTIVE' })}
              />
            )}
            <Button
              label={t('actions.delete')}
              icon="pi pi-trash"
              severity="danger"
              text
              size="small"
              onClick={() => showConfirm(
                t('confirmDeleteTitle'),
                t('confirmDeleteMessage', { name: row.name }),
                () => deleteMutation.mutateAsync(row.id),
                t('actions.delete'),
                'danger',
              )}
            />
          </div>
        )}
      />
    </DataTable>
    </ReportsTableShell>
    <DeleteConfirmDialog
      confirmation={confirmation}
      onConfirm={handleConfirm}
      onCancel={handleCancel}
      loading={confirmation?.loading ?? false}
    />
    </>
  );
}
