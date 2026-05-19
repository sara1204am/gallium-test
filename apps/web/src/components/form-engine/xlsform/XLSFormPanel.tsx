'use client';

/**
 * XLSFormPanel — XLSForm import + export for a WorkbenchForm.
 * Import: upload .xlsx → parse client-side (exceljs) → persist via API.
 * Export: fetch current form → build .xlsx → trigger download.
 */

import { useState, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { parseXLSForm } from './xlsform-parser';
import { exportXLSForm, downloadBlob } from './xlsform-exporter';
import { updateWorkbenchForm } from '@/lib/api/form-engine';
import type { WorkbenchForm } from '@ga10/shared';

export interface XLSFormPanelProps {
  form: WorkbenchForm;
  projectLanguages: string[];
  onImported?: (form: WorkbenchForm) => void;
}

type ImportStatus = 'idle' | 'parsing' | 'saving' | 'done' | 'error';
type ExportStatus = 'idle' | 'building' | 'done' | 'error';

export function XLSFormPanel({ form, projectLanguages, onImported }: XLSFormPanelProps) {
  const t = useTranslations('formEngine.xlsform');
  const fileRef = useRef<HTMLInputElement>(null);
  const [importStatus, setImportStatus] = useState<ImportStatus>('idle');
  const [exportStatus, setExportStatus] = useState<ExportStatus>('idle');
  const [importError, setImportError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<{ fields: number; languages: string[] } | null>(null);
  const [selectedLangs, setSelectedLangs] = useState<string[]>(projectLanguages);

  const handleImport = async (file: File) => {
    setImportStatus('parsing');
    setImportError(null);
    setImportSummary(null);
    try {
      const schema = await parseXLSForm(file);
      setImportStatus('saving');
      // PUT /api/form-engine/workbench-forms/[id] — autosave the imported schema.
      await updateWorkbenchForm(form.id, {
        fields: schema.fields,
        status: 'ready',
        title: Object.values(schema.meta.title)[0] ?? file.name.replace(/\.xlsx?$/i, ''),
      });
      setImportSummary({
        fields: schema.fields.length,
        languages: schema.meta.languages,
      });
      setImportStatus('done');
      onImported?.({ ...form, fields: schema.fields, status: 'ready' });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
      setImportStatus('error');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    handleImport(file);
  };

  const handleExport = async () => {
    setExportStatus('building');
    setExportError(null);
    try {
      const schema = {
        meta: {
          formId: form.formId ?? String(form.id),
          title: typeof form.titleI18n === 'object' && form.titleI18n !== null
            ? (form.titleI18n as Record<string, string>)
            : { en: form.title ?? 'form' },
          defaultLanguage: selectedLangs[0] ?? 'en',
          languages: selectedLangs,
        },
        settings: {
          formTitle: form.title ?? 'form',
          formId: form.formId ?? String(form.id),
          version: new Date().toISOString().replace(/\D/g, '').slice(0, 12),
        },
        fields: form.fields ?? [],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        choiceLists: ((form.choiceLists ?? {}) as any) as Record<string, Array<{ value: string; label: Record<string, string> }>>,
      };
      const blob = await exportXLSForm(schema, selectedLangs);
      const safeName = (form.title ?? 'form').replace(/[<>:"/\\|?*]+/g, '_').replace(/\s+/g, '_').slice(0, 100) || 'form';
      downloadBlob(blob, `${safeName}.xlsx`);
      setExportStatus('done');
      setTimeout(() => setExportStatus('idle'), 2000);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
      setExportStatus('error');
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-xl">
      <h3 className="text-base font-semibold">{t('title')}</h3>

      {/* Import section */}
      <div className="rounded-lg border border-[var(--color-border)] p-4 flex flex-col gap-3">
        <h4 className="text-sm font-semibold">{t('importTitle')}</h4>
        <p className="text-xs text-[var(--color-muted)]">{t('importDesc')}</p>

        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          onChange={handleFileChange}
          className="hidden"
          aria-label={t('chooseFile')}
        />

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={importStatus === 'parsing' || importStatus === 'saving'}
          className="flex items-center gap-2 rounded-lg border border-dashed border-[var(--color-border)] px-4 py-6 text-sm text-[var(--color-muted)] hover:bg-[var(--color-hover)] justify-center disabled:opacity-50 transition-colors"
        >
          {importStatus === 'parsing' ? (
            <><span className="pi pi-spin pi-spinner" /> {t('parsing')}</>
          ) : importStatus === 'saving' ? (
            <><span className="pi pi-spin pi-spinner" /> {t('saving')}</>
          ) : (
            <><span className="pi pi-upload" /> {t('chooseFile')}</>
          )}
        </button>

        {importStatus === 'done' && importSummary && (
          <div className="flex items-center gap-2 text-green-600 text-xs">
            <span className="pi pi-check-circle" />
            {t('importSuccess', { fields: importSummary.fields, languages: importSummary.languages.join(', ') })}
          </div>
        )}
        {importStatus === 'error' && importError && (
          <div className="flex items-center gap-2 text-red-600 text-xs">
            <span className="pi pi-times-circle" />
            {importError}
          </div>
        )}
      </div>

      {/* Export section */}
      <div className="rounded-lg border border-[var(--color-border)] p-4 flex flex-col gap-3">
        <h4 className="text-sm font-semibold">{t('exportTitle')}</h4>
        <p className="text-xs text-[var(--color-muted)]">{t('exportDesc')}</p>

        {/* Language selector */}
        {projectLanguages.length > 1 && (
          <div>
            <label className="block text-xs font-medium mb-1">{t('exportLanguages')}</label>
            <div className="flex flex-wrap gap-2">
              {projectLanguages.map((lang) => (
                <label key={lang} className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedLangs.includes(lang)}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedLangs((p) => [...p, lang]);
                      else setSelectedLangs((p) => p.filter((l) => l !== lang));
                    }}
                    className="accent-[var(--color-primary)]"
                  />
                  {lang.toUpperCase()}
                </label>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleExport}
          disabled={exportStatus === 'building' || selectedLangs.length === 0}
          className="flex items-center gap-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-fg)] px-4 py-2 text-sm font-medium justify-center disabled:opacity-50"
        >
          {exportStatus === 'building' ? (
            <><span className="pi pi-spin pi-spinner text-xs" /> {t('exporting')}</>
          ) : exportStatus === 'done' ? (
            <><span className="pi pi-check text-xs" /> {t('exported')}</>
          ) : (
            <><span className="pi pi-download text-xs" /> {t('exportBtn')}</>
          )}
        </button>

        {exportStatus === 'error' && exportError && (
          <div className="flex items-center gap-2 text-red-600 text-xs">
            <span className="pi pi-times-circle" />
            {exportError}
          </div>
        )}
      </div>
    </div>
  );
}
