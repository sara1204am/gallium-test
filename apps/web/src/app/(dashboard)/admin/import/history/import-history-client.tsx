'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Button } from 'primereact/button';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { useTranslations } from 'next-intl';
import { useImportHistory } from '@/hooks/useImportWizard';
import { useImportTables } from '@/hooks/useImportWizard';
import type { ImportLevel } from '@ga10/shared/schemas/import-registry';

const STATUS_OPTIONS = ['QUEUED', 'MAPPING', 'VALIDATED', 'VALIDATING', 'EXECUTING', 'DONE', 'PARTIAL', 'FAILED', 'ROLLED_BACK'] as const;

export function ImportHistoryClient() {
  const t = useTranslations('dashboardPages.adminImport');
  const [entityType, setEntityType] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [level, setLevel] = useState<ImportLevel | null>(null);
  const [dateRange, setDateRange] = useState<[Date | null, Date | null] | null>(null);

  const tables = useImportTables();
  const history = useImportHistory({
    entityType: entityType ?? undefined,
    status: status ?? undefined,
    level: level ?? undefined,
    dateFrom: dateRange?.[0]?.toISOString(),
    dateTo: dateRange?.[1]?.toISOString(),
    limit: 50,
  });

  const entityOptions = useMemo(
    () => (tables.data?.entities ?? []).map((e) => ({ label: e.label, value: e.entityType })),
    [tables.data],
  );
  const statusOptions = useMemo(
    () => STATUS_OPTIONS.map((s) => ({ label: t(`status.${s.toLowerCase()}`), value: s })),
    [t],
  );
  const levelOptions = [
    { label: t('history.allLevels'), value: null },
    { label: t('history.levelSingle'), value: 'SINGLE' as const },
    { label: t('history.levelMulti'), value: 'MULTI' as const },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header
        className="flex flex-col gap-1"
        style={{ paddingBottom: 16, borderBottom: '1px solid var(--color-border)' }}
      >
        <p style={{ margin: 0, color: 'var(--color-muted)', fontSize: 13 }}>
          <Link href="/admin/import">Admin / Import</Link> / {t('history.breadcrumb')}
        </p>
        <h1 style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 600 }}>{t('history.title')}</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' }}>{t('history.subtitle')}</p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('history.entityFilter')}</label>
          <Dropdown
            value={entityType}
            options={entityOptions}
            optionLabel="label"
            optionValue="value"
            placeholder={t('history.allEntities')}
            onChange={(e) => setEntityType(e.value)}
            showClear
          />
        </div>
        <div className="flex flex-col gap-1">
          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('history.statusFilter')}</label>
          <Dropdown
            value={status}
            options={statusOptions}
            optionLabel="label"
            optionValue="value"
            placeholder={t('history.allStatuses')}
            onChange={(e) => setStatus(e.value)}
            showClear
          />
        </div>
        <div className="flex flex-col gap-1">
          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('history.levelFilter')}</label>
          <Dropdown
            value={level}
            options={levelOptions}
            optionLabel="label"
            optionValue="value"
            onChange={(e) => setLevel(e.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('history.dateRange')}</label>
          <Calendar
            value={dateRange}
            onChange={(e) => setDateRange(e.value as [Date | null, Date | null] | null)}
            selectionMode="range"
            readOnlyInput
            dateFormat="yy-mm-dd"
            showIcon
          />
        </div>
        <Button
          type="button"
          label={t('history.newImport')}
          icon="pi pi-plus"
          size="small"
          onClick={() => {
            window.location.href = '/admin/import';
          }}
        />
      </div>

      <DataTable
        value={history.data?.batches ?? []}
        loading={history.isLoading}
        paginator
        rows={20}
        size="small"
        emptyMessage={t('history.empty')}
        stripedRows
      >
        <Column
          field="id"
          header={t('history.columns.batch')}
          body={(row) => (
            <Link
              href={`/admin/import/history/${encodeURIComponent(row.id)}`}
              style={{ color: 'var(--color-primary)', fontFamily: 'monospace', fontSize: 12 }}
            >
              {row.id.slice(0, 8)}…
            </Link>
          )}
        />
        <Column field="entityType" header={t('history.columns.entity')} />
        <Column
          field="level"
          header={t('history.columns.level')}
          body={(row) => t(`level.${row.level.toLowerCase()}`)}
        />
        <Column
          field="status"
          header={t('history.columns.status')}
          body={(row) => (
            <span
              style={{
                fontSize: 11,
                padding: '1px 8px',
                borderRadius: 10,
                background: statusBg(row.status),
                color: statusFg(row.status),
              }}
            >
              {t(`status.${row.status.toLowerCase()}`)}
            </span>
          )}
        />
        <Column
          field="totalRows"
          header={t('history.columns.total')}
          body={(row) => row.totalRows.toLocaleString()}
        />
        <Column
          field="importedCount"
          header={t('history.columns.imported')}
          body={(row) => (
            <span style={{ color: '#065f46' }}>{row.importedCount.toLocaleString()}</span>
          )}
        />
        <Column
          field="failedCount"
          header={t('history.columns.failed')}
          body={(row) => (
            <span style={{ color: row.failedCount > 0 ? 'var(--color-danger, #dc2626)' : 'var(--color-muted)' }}>
              {row.failedCount.toLocaleString()}
            </span>
          )}
        />
        <Column
          field="fileName"
          header={t('history.columns.file')}
          body={(row) => (
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>{row.fileName}</span>
          )}
        />
        <Column
          field="createdAt"
          header={t('history.columns.created')}
          body={(row) => new Date(row.createdAt).toLocaleString()}
        />
      </DataTable>
    </div>
  );
}

function statusBg(s: string): string {
  if (s === 'DONE') return '#d1fae5';
  if (s === 'FAILED' || s === 'ROLLED_BACK') return '#fee2e2';
  if (s === 'QUEUED' || s === 'VALIDATING' || s === 'EXECUTING') return '#dbeafe';
  if (s === 'PARTIAL') return '#fef3c7';
  return '#f3f4f6';
}

function statusFg(s: string): string {
  if (s === 'DONE') return '#065f46';
  if (s === 'FAILED' || s === 'ROLLED_BACK') return '#991b1b';
  if (s === 'QUEUED' || s === 'VALIDATING' || s === 'EXECUTING') return '#1e40af';
  if (s === 'PARTIAL') return '#92400e';
  return 'var(--color-muted)';
}
