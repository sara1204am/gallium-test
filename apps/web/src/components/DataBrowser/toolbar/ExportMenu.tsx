'use client';

import { useTranslations } from 'next-intl';
import type { ColumnDef, Row } from '../types';
import { cl } from '../styles';
import { exportToCsv } from '../exportCsv';
import { exportToPdf } from '../exportPdf';
import { exportToXlsx } from '../exportXlsx';

// ─── Export dropdown (CSV / XLSX / PDF / copy TSV) ─────────────────────────────

interface ExportMenuProps<R extends Row> {
  exportFilename: string;
  columns: ColumnDef[];
  displayedRows: R[];
  enablePdfExport: boolean;
  open: boolean;
  setOpen: (updater: (v: boolean) => boolean) => void;
  closeOthers: () => void;
  onCopyTsv: () => void;
}

export function ExportMenu<R extends Row>({
  exportFilename,
  columns,
  displayedRows,
  enablePdfExport,
  open,
  setOpen,
  closeOthers,
  onCopyTsv,
}: ExportMenuProps<R>) {
  const t = useTranslations('dataBrowser');

  return (
    <div className={cl.popoverWrap}>
      <button type="button"
        onClick={() => { setOpen((v) => !v); closeOthers(); }}
        className={cl.toolbarBtnOutlined}>
        <span className="pi pi-download" style={{ fontSize: 12 }} />
        {t('exportBtn')}
      </button>
      {open && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 198 }} onClick={() => setOpen(() => false)} />
          <div className={cl.popover} style={{ minWidth: 180, right: 0, zIndex: 199, padding: '4px 0' }}>
            <button type="button" onClick={() => { exportToCsv(exportFilename, columns, displayedRows); setOpen(() => false); }} className={cl.menuItem}>
              <span className="pi pi-file" style={{ fontSize: 12, color: 'var(--color-muted)', marginRight: 8 }} />
              {t('exportCsv')}
            </button>
            <button type="button" onClick={() => { void exportToXlsx(exportFilename, columns, displayedRows); setOpen(() => false); }} className={cl.menuItem}>
              <span className="pi pi-file-excel" style={{ fontSize: 12, color: 'var(--color-muted)', marginRight: 8 }} />
              {t('exportXlsx')}
            </button>
            {enablePdfExport && (
              <button type="button" onClick={() => { void exportToPdf(exportFilename, columns, displayedRows); setOpen(() => false); }} className={cl.menuItem}>
                <span className="pi pi-file-pdf" style={{ fontSize: 12, color: 'var(--color-muted)', marginRight: 8 }} />
                {t('exportPdf')}
              </button>
            )}
            <button type="button" onClick={onCopyTsv} className={cl.menuItem}>
              <span className="pi pi-copy" style={{ fontSize: 12, color: 'var(--color-muted)', marginRight: 8 }} />
              {t('copyTsv')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
