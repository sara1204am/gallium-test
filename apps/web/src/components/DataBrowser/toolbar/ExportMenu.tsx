'use client';

import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef, Row } from '../types';
import { cl } from '../styles';
import { exportToCsv } from '../exportCsv';
import { exportToPdf } from '../exportPdf';
import { exportToXlsx } from '../exportXlsx';

// ─── Export dropdown (CSV / XLSX / PDF / copy TSV) ─────────────────────────────

const exportSectionTitle: CSSProperties = {
  padding: '7px 14px 5px',
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--color-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  borderBottom: '1px solid var(--color-border)',
};
const exportItem: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px' };
const exportItemText: CSSProperties = { display: 'flex', flexDirection: 'column' };
const exportItemLabel: CSSProperties = { fontSize: 13, fontWeight: 500, color: 'var(--color-fg)' };
const exportItemSub: CSSProperties = { fontSize: 11, color: 'var(--color-muted)' };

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
          <div className={cl.popover} style={{ minWidth: 240, right: 0, zIndex: 199, padding: '4px 0' }}>
            <div style={exportSectionTitle}>{t('exportBtn')}</div>
            <button type="button" onClick={() => { exportToCsv(exportFilename, columns, displayedRows); setOpen(() => false); }} className={cl.menuItem} style={exportItem}>
              <span className="pi pi-file" style={{ fontSize: 16, color: 'var(--color-primary)', flexShrink: 0 }} />
              <span style={exportItemText}>
                <span style={exportItemLabel}>{t('export.csvLabel')}</span>
                <span style={exportItemSub}>{t('export.filtersSub')}</span>
              </span>
            </button>
            <button type="button" onClick={() => { void exportToXlsx(exportFilename, columns, displayedRows); setOpen(() => false); }} className={cl.menuItem} style={exportItem}>
              <span className="pi pi-file-excel" style={{ fontSize: 16, color: 'var(--color-primary)', flexShrink: 0 }} />
              <span style={exportItemText}>
                <span style={exportItemLabel}>{t('export.xlsxLabel')}</span>
                <span style={exportItemSub}>{t('export.filtersSub')}</span>
              </span>
            </button>
            {enablePdfExport && (
              <button type="button" onClick={() => { void exportToPdf(exportFilename, columns, displayedRows); setOpen(() => false); }} className={cl.menuItem} style={exportItem}>
                <span className="pi pi-file-pdf" style={{ fontSize: 16, color: 'var(--color-primary)', flexShrink: 0 }} />
                <span style={exportItemText}>
                  <span style={exportItemLabel}>{t('export.pdfLabel')}</span>
                  <span style={exportItemSub}>{t('export.pdfSub')}</span>
                </span>
              </button>
            )}
            <div className={cl.settingsDivider} />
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
