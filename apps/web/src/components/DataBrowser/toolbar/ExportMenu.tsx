'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from '@/components/databrowser-ui';
import type { ColumnDef, Row } from '../types';
import { exportToCsv } from '../exportCsv';
import { exportToPdf } from '../exportPdf';
import { exportToXlsx } from '../exportXlsx';

// ─── Export dropdown — visible/selected scope (FN4) + soft-limit (FN5) ─────────

type Fmt = 'csv' | 'xlsx' | 'pdf';
type Scope = 'visible' | 'selected';

const SOFT_LIMIT = Number(process.env.NEXT_PUBLIC_EXPORT_SOFT_LIMIT) || 5000;

interface ExportMenuProps<R extends Row> {
  exportFilename: string;
  columns: ColumnDef[];
  displayedRows: R[];
  selectedRows: R[];
  enablePdfExport: boolean;
  open: boolean;
  setOpen: (updater: (v: boolean) => boolean) => void;
  closeOthers: () => void;
  /** Full-dataset server export URL builder (undefined → option hidden). */
  serverExportUrl?: (format: 'csv' | 'xlsx') => string | null;
  onCopyTsv: () => void;
}

export function ExportMenu<R extends Row>({
  exportFilename,
  columns,
  displayedRows,
  selectedRows,
  enablePdfExport,
  open,
  setOpen,
  closeOthers,
  serverExportUrl,
  onCopyTsv,
}: ExportMenuProps<R>) {
  const t = useTranslations('dataBrowser');
  const [pending, setPending] = useState<{ fmt: Fmt; scope: Scope; count: number } | null>(null);

  function downloadServer(format: 'csv' | 'xlsx') {
    const url = serverExportUrl?.(format);
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setOpen(() => false);
  }

  const hasSelection = selectedRows.length > 0;
  const formats: { fmt: Fmt; icon: string; enabled: boolean }[] = [
    { fmt: 'csv', icon: 'pi-file', enabled: true },
    { fmt: 'xlsx', icon: 'pi-file-excel', enabled: true },
    { fmt: 'pdf', icon: 'pi-file-pdf', enabled: enablePdfExport },
  ];

  function runExport(fmt: Fmt, rows: R[]) {
    if (fmt === 'csv') exportToCsv(exportFilename, columns, rows);
    else if (fmt === 'xlsx') void exportToXlsx(exportFilename, columns, rows);
    else void exportToPdf(exportFilename, columns, rows);
    setOpen(() => false);
  }

  function requestExport(fmt: Fmt, scope: Scope) {
    const rows = scope === 'selected' ? selectedRows : displayedRows;
    if (rows.length > SOFT_LIMIT) {
      setPending({ fmt, scope, count: rows.length });
      setOpen(() => false);
      return;
    }
    runExport(fmt, rows);
  }

  const scopeRow = (scope: Scope, enabled: boolean) =>
    formats
      .filter((f) => f.enabled)
      .map((f) => (
        <button
          key={`${scope}-${f.fmt}`}
          type="button"
          role="menuitem"
          disabled={!enabled}
          onClick={() => requestExport(f.fmt, scope)}
          className="g-menu-item"
          style={!enabled ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
        >
          <span
            className={`pi ${f.icon} g-menu-ico`}
            style={{ color: enabled ? 'var(--g-primary)' : 'var(--g-subtle)' }}
            aria-hidden="true"
          />
          <span className="grow">{t(`export.${f.fmt}Label`)}</span>
        </button>
      ));

  return (
    <div className="g-menu-wrap">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          closeOthers();
        }}
        className="g-btn g-btn-sm g-btn-secondary"
      >
        <span className="pi pi-download" style={{ fontSize: 12 }} aria-hidden="true" />
        {t('exportBtn')}
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setOpen(() => false)} />
          <div className="g-menu" style={{ right: 0, zIndex: 199, minWidth: 240 }} role="menu">
            <div className="g-menu-label">{t('export.scopeVisible', { count: displayedRows.length })}</div>
            {scopeRow('visible', true)}
            <div className="g-menu-sep" />
            <div className="g-menu-label">{t('export.scopeSelected', { count: selectedRows.length })}</div>
            {scopeRow('selected', hasSelection)}
            <div className="g-menu-sep" />
            {serverExportUrl && (
              <>
                <div className="g-menu-label">{t('export.scopeAll')}</div>
                <button type="button" role="menuitem" onClick={() => downloadServer('csv')} className="g-menu-item">
                  <span className="pi pi-file g-menu-ico" style={{ color: 'var(--g-primary)' }} aria-hidden="true" />
                  <span className="grow">{t('export.csvLabel')}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => downloadServer('xlsx')} className="g-menu-item">
                  <span className="pi pi-file-excel g-menu-ico" style={{ color: 'var(--g-primary)' }} aria-hidden="true" />
                  <span className="grow">{t('export.xlsxLabel')}</span>
                </button>
                <div className="g-menu-sep" />
              </>
            )}
            <button type="button" role="menuitem" onClick={onCopyTsv} className="g-menu-item">
              <span className="pi pi-copy g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('copyTsv')}</span>
            </button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={pending !== null}
        title={t('export.softLimitTitle')}
        message={pending ? t('export.softLimitMessage', { count: pending.count }) : ''}
        confirmLabel={t('export.softLimitConfirm')}
        cancelLabel={t('filterCancel')}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) runExport(pending.fmt, pending.scope === 'selected' ? selectedRows : displayedRows);
          setPending(null);
        }}
      />
    </div>
  );
}
