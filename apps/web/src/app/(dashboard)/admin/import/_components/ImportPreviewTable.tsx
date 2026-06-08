'use client';

import { useMemo } from 'react';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import type { DataImportRowError, DataImportRowResult } from '@ga10/shared/schemas/import-registry';
import { RowDiffCell } from './RowDiffCell';
import { useTranslations } from 'next-intl';

export interface ImportPreviewRow {
  rowIndex: number;
  status?: 'PENDING' | 'VALIDATED' | 'INVALID' | 'DONE' | 'FAILED';
  operation?: 'CREATE' | 'UPDATE';
  fieldErrors?: DataImportRowError[];
  data: Record<string, string>;
  diff?: Record<string, { from: unknown; to: unknown }>;
}

export interface ImportPreviewTableProps {
  rows: ImportPreviewRow[];
  columns: string[];
  showDiff?: boolean;
  pageSize?: number;
  emptyMessage?: string;
}

export function ImportPreviewTable({ rows, columns, showDiff = false, pageSize = 20, emptyMessage }: ImportPreviewTableProps) {
  const t = useTranslations('dashboardPages.adminImport');

  const errorIndex = useMemo(() => {
    const idx = new Map<number, DataImportRowError[]>();
    for (const r of rows) {
      if (r.fieldErrors && r.fieldErrors.length > 0) idx.set(r.rowIndex, r.fieldErrors);
    }
    return idx;
  }, [rows]);

  const statusTemplate = (row: ImportPreviewRow) => {
    if (row.status === 'FAILED') {
      return <span style={statusBadge('var(--color-danger, #dc2626)', '#fee2e2')}>{t('preview.statusFailed')}</span>;
    }
    if (row.status === 'INVALID') {
      return <span style={statusBadge('var(--color-danger, #dc2626)', '#fee2e2')}>{t('preview.statusInvalid')}</span>;
    }
    if (row.status === 'VALIDATED') {
      return <span style={statusBadge('#065f46', '#d1fae5')}>{t('preview.statusValidated')}</span>;
    }
    if (row.status === 'DONE' && row.operation === 'UPDATE') {
      return <span style={statusBadge('#2563eb', '#dbeafe')}>{t('preview.statusUpdated')}</span>;
    }
    if (row.status === 'DONE') {
      return <span style={statusBadge('#065f46', '#d1fae5')}>{t('preview.statusCreated')}</span>;
    }
    if (errorIndex.has(row.rowIndex)) {
      return <span style={statusBadge('var(--color-danger, #dc2626)', '#fee2e2')}>{t('preview.statusError')}</span>;
    }
    return <span style={statusBadge('var(--color-muted)', '#f3f4f6')}>{t('preview.statusPending')}</span>;
  };

  return (
    <DataTable
      value={rows}
      paginator
      rows={pageSize}
      size="small"
      scrollable
      scrollHeight="420px"
      stripedRows
      emptyMessage={emptyMessage ?? t('preview.empty')}
    >
      <Column
        header="#"
        field="rowIndex"
        style={{ width: 60 }}
        body={(r: ImportPreviewRow) => (
          <span style={{ color: 'var(--color-muted)', fontFamily: 'monospace', fontSize: 12 }}>{r.rowIndex + 1}</span>
        )}
      />
      <Column
        header={t('preview.statusHeader')}
        style={{ width: 110 }}
        body={statusTemplate}
      />
      {columns.map((col) => (
        <Column
          key={col}
          header={col}
          field={col}
          style={{ minWidth: 140 }}
          body={(r: ImportPreviewRow) => {
            if (showDiff && r.diff && r.diff[col]) {
              return <RowDiffCell from={r.diff[col]!.from} to={r.diff[col]!.to} />;
            }
            return <span>{r.data[col] ?? ''}</span>;
          }}
        />
      ))}
    </DataTable>
  );
}

function statusBadge(fg: string, bg: string): React.CSSProperties {
  return {
    display: 'inline-block',
    padding: '1px 8px',
    borderRadius: 10,
    fontSize: 11,
    fontWeight: 500,
    color: fg,
    background: bg,
    whiteSpace: 'nowrap',
  };
}
