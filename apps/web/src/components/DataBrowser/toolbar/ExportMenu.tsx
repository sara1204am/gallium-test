'use client';

import { useTranslations } from 'next-intl';
import type { ColumnDef, Row } from '../types';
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
            <div className="g-menu-label">{t('exportBtn')}</div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                exportToCsv(exportFilename, columns, displayedRows);
                setOpen(() => false);
              }}
              className="g-menu-item"
            >
              <span className="pi pi-file g-menu-ico" style={{ color: 'var(--g-primary)' }} aria-hidden="true" />
              <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                <span>{t('export.csvLabel')}</span>
                <span style={{ fontSize: 11, color: 'var(--g-muted)' }}>{t('export.filtersSub')}</span>
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void exportToXlsx(exportFilename, columns, displayedRows);
                setOpen(() => false);
              }}
              className="g-menu-item"
            >
              <span className="pi pi-file-excel g-menu-ico" style={{ color: 'var(--g-primary)' }} aria-hidden="true" />
              <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                <span>{t('export.xlsxLabel')}</span>
                <span style={{ fontSize: 11, color: 'var(--g-muted)' }}>{t('export.filtersSub')}</span>
              </span>
            </button>
            {enablePdfExport && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  void exportToPdf(exportFilename, columns, displayedRows);
                  setOpen(() => false);
                }}
                className="g-menu-item"
              >
                <span className="pi pi-file-pdf g-menu-ico" style={{ color: 'var(--g-primary)' }} aria-hidden="true" />
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span>{t('export.pdfLabel')}</span>
                  <span style={{ fontSize: 11, color: 'var(--g-muted)' }}>{t('export.pdfSub')}</span>
                </span>
              </button>
            )}
            <div className="g-menu-sep" />
            <button type="button" role="menuitem" onClick={onCopyTsv} className="g-menu-item">
              <span className="pi pi-copy g-menu-ico" style={{ fontSize: 12 }} aria-hidden="true" />
              <span className="grow">{t('copyTsv')}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
