'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DataTable, type DataTableStateEvent } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { listKeys, type ApiKey } from '@/lib/api/translations';
import { KeyPathDisplay, StatusTag, Icon } from '../ui';
import { ValueCell } from './ValueCell';
import { MultiSelectToolbar } from './MultiSelectToolbar';
import { MobileKeyCards } from './MobileKeyCards';
import { CodeCopyCell } from './CodeCopyCell';
import type { IconName, StatusTagValue } from '../ui';

export interface KeyTableProps {
  onEdit: (id: string) => void;
  onDelete: (key: ApiKey) => void;
  onHistory: (id: string) => void;
  onSelectionChange?: (selected: ApiKey[]) => void;
  /** Languages to render as columns (active langs only). */
  languages: Array<{ code: string; name: string; flag: string | null }>;
  /** Forwarded to MultiSelectToolbar — opens the bulk-review dialog. */
  onBatchReady?: (batchId: string) => void;
}

/**
 * Compact icon button for the per-row actions column. Mirrors the prototype
 * `IconBtn` (ui.jsx lines 57–83): transparent by default, `--tm-border-light`
 * hover wash, `--tm-text-2` foreground, rounded, keyboard-focusable.
 */
function RowActionButton({
  icon,
  title,
  ariaLabel,
  onClick,
}: {
  icon: IconName;
  title: string;
  ariaLabel: string;
  onClick: () => void;
}) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      className="tm-reset-btn tm-focusable"
      title={title}
      aria-label={ariaLabel}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: 7,
        color: 'var(--tm-text-2)',
        background: hover ? 'var(--tm-border-light)' : 'transparent',
        transition: 'background .12s, color .12s',
      }}
    >
      <Icon name={icon} size={14} color="currentColor" />
    </button>
  );
}

/**
 * PrimeReact DataTable with lazy server-side paging. URL-synced filters
 * (read from `useSearchParams`), debounced search via `TranslationsToolbar`.
 */
export function KeyTable({
  onEdit,
  onDelete,
  onHistory,
  onSelectionChange,
  languages,
  onBatchReady,
}: KeyTableProps) {
  const sp = useSearchParams();
  const t = useTranslations('translationManager.table');
  const tAria = useTranslations('translationManager.shell.aria');

  const [rows, setRows] = useState<ApiKey[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [first, setFirst] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [selected, setSelected] = useState<ApiKey[]>([]);

  // Re-read query params each render so the toolbar drives this table.
  const search = sp.get('search') ?? undefined;
  const namespace = sp.get('namespace') ?? undefined;
  const status = sp.get('status') ?? undefined;
  const missingLang = sp.get('missingLang') ?? undefined;
  const needsReview = sp.get('needsReview') === '1' ? true : undefined;

  const fetchPage = useCallback(
    async (firstIdx: number, size: number) => {
      setLoading(true);
      try {
        const page = Math.floor(firstIdx / size) + 1;
        const res = await listKeys({
          page,
          pageSize: size,
          search: search || undefined,
          namespace: namespace && namespace !== 'all' ? namespace : undefined,
          status:
            status && status !== 'all'
              ? (status as 'Complete' | 'Incomplete' | 'Draft' | 'Orphaned')
              : undefined,
          missingLang: missingLang && missingLang !== 'all' ? missingLang : undefined,
          needsReview,
        });
        setRows(res.keys);
        setTotal(res.total);
      } finally {
        setLoading(false);
      }
    },
    [search, namespace, status, missingLang, needsReview],
  );

  useEffect(() => {
    void fetchPage(first, pageSize);
  }, [fetchPage, first, pageSize]);

  // Reset to first page when filters change.
  useEffect(() => {
    setFirst(0);
  }, [search, namespace, status, missingLang, needsReview]);

  const onPage = (e: DataTableStateEvent) => {
    setFirst(e.first ?? 0);
    setPageSize(e.rows ?? 25);
  };

  const onSelChange = (e: { value: ApiKey[] }) => {
    setSelected(e.value);
    onSelectionChange?.(e.value);
  };

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        overflow: 'hidden',
      }}
    >
      {/* Mobile (≤767px): compact card list instead of the wide table (P1-2).
          `tm-mobile-only` supplies the desktop `display:none` base that the
          `tm-table-mobile-cards` media rule flips on at ≤767px. */}
      <div
        className="tm-table-mobile-cards tm-mobile-only"
        style={{ flexDirection: 'column', width: '100%' }}
      >
        <MobileKeyCards
          rows={rows}
          languages={languages}
          onEdit={onEdit}
          onHistory={onHistory}
          onDelete={onDelete}
          loading={loading}
          emptyMessage={t('emptyMessage')}
        />
      </div>

      {/* Desktop/tablet: scrollable DataTable — PrimeReact scrollable mode handles
          both horizontal scroll (thead+tbody in sync) and vertical scroll (tbody only),
          with the thead rendered sticky. tm-hscroll is intentionally omitted here
          because it would create a nested scroll context that breaks sticky. */}
      <div className="tm-table-desktop" style={{ flex: 1, minHeight: 0 }}>
        <DataTable
          value={rows}
          lazy
          paginator
          first={first}
          rows={pageSize}
          totalRecords={total}
          onPage={onPage}
          loading={loading}
          rowsPerPageOptions={[25, 50, 100]}
          selectionMode={null}
          selection={selected}
          onSelectionChange={onSelChange}
          dataKey="id"
          emptyMessage={t('emptyMessage')}
          scrollable
          scrollHeight="flex"
          style={{ fontFamily: 'var(--tm-font)' }}
          rowClassName={() => 'tm-keyrow'}
        >
          <Column selectionMode="multiple" headerStyle={{ width: 34 }} />
          <Column
            header={t('columnKeyPath')}
            body={(row: ApiKey) => (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  cursor: 'pointer',
                  minWidth: 0,
                }}
                onClick={() => onEdit(row.id)}
              >
                <KeyPathDisplay keyPath={row.keyPath} />
                {row.description && (
                  <span title={row.description} style={{ cursor: 'help', display: 'inline-flex' }}>
                    <Icon name="info" size={12} color="var(--tm-text-3)" />
                  </span>
                )}
              </div>
            )}
            style={{ minWidth: 220 }}
          />
          <Column
            header={t('columnCode')}
            body={(row: ApiKey) => <CodeCopyCell code={row.code} />}
            headerClassName="tm-col-code"
            bodyClassName="tm-col-code"
            style={{ width: 180 }}
          />
          {languages.map((lang) => (
            <Column
              key={lang.code}
              header={`${lang.flag ?? ''} ${lang.name}`}
              body={(row: ApiKey) => <ValueCell val={row.values[lang.code]} />}
              style={{ width: 200 }}
            />
          ))}
          <Column
            header={t('columnStatus')}
            body={(row: ApiKey) => <StatusTag status={row.status as StatusTagValue} />}
            style={{ width: 110 }}
          />
          <Column
            header={t('columnActions')}
            body={(row: ApiKey) => (
              <div style={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                <RowActionButton
                  icon="pencil"
                  title={t('actionEdit')}
                  ariaLabel={tAria('edit')}
                  onClick={() => onEdit(row.id)}
                />
                <RowActionButton
                  icon="clock"
                  title={t('actionHistory')}
                  ariaLabel={tAria('history')}
                  onClick={() => onHistory(row.id)}
                />
                <RowActionButton
                  icon="trash"
                  title={t('actionDelete')}
                  ariaLabel={tAria('delete')}
                  onClick={() => onDelete(row)}
                />
              </div>
            )}
            headerStyle={{ width: 96, textAlign: 'right' }}
          />
        </DataTable>
      </div>

      <MultiSelectToolbar
        selected={selected}
        onClear={() => setSelected([])}
        onRefresh={() => void fetchPage(first, pageSize)}
        languages={languages}
        onBatchReady={onBatchReady}
      />
    </div>
  );
}
