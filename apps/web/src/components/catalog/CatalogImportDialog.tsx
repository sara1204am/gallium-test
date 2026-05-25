'use client';

import { useState, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import { Dropdown } from 'primereact/dropdown';
import { Message } from 'primereact/message';
import { Steps } from 'primereact/steps';
import { FileUpload } from 'primereact/fileupload';
import { Tag } from 'primereact/tag';
import { executeImport, getImportTemplateFile, type ImportResult } from '@/lib/api/catalog-import';
import { LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';

const SUPPORTED_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;
type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB

interface CatalogImportDialogProps {
  catalogId: string;
  catalogCode: string;
  onClose: () => void;
  onImported: () => void;
}

type Step = 'upload' | 'map' | 'preview' | 'result';

const STEP_ORDER: Step[] = ['upload', 'map', 'preview', 'result'];

export function CatalogImportDialog({ catalogId, catalogCode, onClose, onImported }: CatalogImportDialogProps) {
  const t = useTranslations('dashboardPages');
  const fileUploadRef = useRef<FileUpload>(null);

  const [step, setStep] = useState<Step>('upload');
  const [csvContent, setCsvContent] = useState('');
  const [csvColumns, setCsvColumns] = useState<string[]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [previewRows, setPreviewRows] = useState<Record<string, string>[]>([]);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [aiTranslate, setAiTranslate] = useState(true);
  const [sourceLang, setSourceLang] = useState<SupportedLocale>('es');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeStepIndex = STEP_ORDER.indexOf(step);

  const stepModel = [
    { label: t('catalogs.workbench.importStepUpload') },
    { label: t('catalogs.workbench.importStepMap') },
    { label: t('catalogs.workbench.importStepPreview') },
    { label: t('catalogs.workbench.importStepResult') },
  ];

  const mappedFields = [
    'code',
    'sort_order',
    'active',
    'parent_code',
    ...SUPPORTED_LOCALES.map((l) => `label_${l}`),
  ];

  const unmappedCodeField = !columnMapping['code'] || !csvColumns.includes(columnMapping['code']);

  const fieldLabel = (field: string): string => {
    if (field === 'code') return `${t('catalogs.workbench.code')} *`;
    if (field === 'sort_order') return t('catalogs.workbench.clearSort');
    if (field === 'active') return t('catalogs.workbench.edit');
    if (field === 'parent_code') return t('catalogs.workbench.parentCatalog');
    if (field.startsWith('label_')) {
      const locale = field.replace('label_', '') as Locale;
      return `${t('catalogs.workbench.labels')} (${LOCALE_CONFIG[locale]?.label ?? locale})`;
    }
    return field;
  };

  const handleFileSelect = async (e: { files: File[] }) => {
    const file = e.files[0];
    if (!file) return;
    setError(null);

    if (file.size > MAX_IMPORT_BYTES) {
      setError(t('catalogs.workbench.importFileTooLarge', { maxMb: 5 }));
      fileUploadRef.current?.clear();
      return;
    }

    try {
      const text = await file.text();
      setCsvContent(text);

      const { parse } = await import('csv-parse/sync');
      const records: Record<string, string>[] = parse(text, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      });

      if (records.length === 0 || !records[0]) {
        setError(t('catalogs.workbench.importEmptyFile'));
        fileUploadRef.current?.clear();
        return;
      }

      const columns = Object.keys(records[0]);
      setCsvColumns(columns);
      setPreviewRows(records.slice(0, 5));

      // Auto-detect mapping
      const mapping: Record<string, string> = {};
      const patterns: Record<string, RegExp[]> = {
        code: [/^code$/i, /^codigo$/i, /^código$/i, /^id$/i],
        sort_order: [/^sort/i, /^order/i, /^orden$/i, /^position$/i],
        active: [/^active$/i, /^activo$/i, /^status$/i, /^enabled$/i],
        parent_code: [/^parent/i, /^padre/i],
      };

      for (const col of columns) {
        const trimmed = col.trim();
        for (const locale of SUPPORTED_LOCALES) {
          const labelKey = `label_${locale}`;
          if (
            new RegExp(`^label_${locale}$`, 'i').test(trimmed) ||
            new RegExp(`^${locale}_label$`, 'i').test(trimmed) ||
            new RegExp(`^name_${locale}$`, 'i').test(trimmed)
          ) {
            mapping[labelKey] = trimmed;
            break;
          }
        }
        if (!Object.values(mapping).includes(trimmed)) {
          for (const [key, regexps] of Object.entries(patterns)) {
            if (regexps.some((r) => r.test(trimmed)) && !mapping[key]) {
              mapping[key] = trimmed;
              break;
            }
          }
        }
      }

      setColumnMapping(mapping);
      setStep('map');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('catalogs.workbench.importParseFailed'));
      fileUploadRef.current?.clear();
    }
  };

  const handleDryRun = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await executeImport({
        catalogId,
        csvContent,
        columnMapping,
        updateExisting,
        aiTranslate,
        sourceLang,
        dryRun: true,
      });
      setResult(res);
      setStep('preview');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('catalogs.workbench.importFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleExecute = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await executeImport({
        catalogId,
        csvContent,
        columnMapping,
        updateExisting,
        aiTranslate,
        sourceLang,
        dryRun: false,
      });
      setResult(res);
      setStep('result');
      if (res.success) onImported();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('catalogs.workbench.importFailed'));
    } finally {
      setLoading(false);
    }
  };

  const localeOptions = SUPPORTED_LOCALES.map((l) => ({
    label: `${LOCALE_CONFIG[l as Locale]?.flag ?? ''} ${LOCALE_CONFIG[l as Locale]?.label ?? l}`,
    value: l,
  }));

  const columnOptions = [
    { label: t('catalogs.workbench.importSkipColumn'), value: '' },
    ...csvColumns.map((col) => ({ label: col, value: col })),
  ];

  // ─── Footer per step ──────────────────────────────────────────────────────────
  const footer = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      {/* Left side */}
      <div>
        {step === 'upload' && (
          <Button
            label={t('catalogs.workbench.cancel')}
            icon="pi pi-times"
            text
            onClick={onClose}
          />
        )}
        {step === 'map' && (
          <Button
            label={t('catalogs.workbench.importBack')}
            icon="pi pi-arrow-left"
            text
            disabled={loading}
            onClick={() => { setError(null); setStep('upload'); fileUploadRef.current?.clear(); }}
          />
        )}
        {step === 'preview' && (
          <Button
            label={t('catalogs.workbench.importBack')}
            icon="pi pi-arrow-left"
            text
            disabled={loading}
            onClick={() => { setError(null); setStep('map'); }}
          />
        )}
        {step === 'result' && <span />}
      </div>

      {/* Right side */}
      <div>
        {step === 'upload' && (
          <Button
            label={t('catalogs.workbench.importDownloadTemplate')}
            icon="pi pi-file-export"
            text
            severity="secondary"
            onClick={getImportTemplateFile}
          />
        )}
        {step === 'map' && (
          <Button
            label={loading ? t('catalogs.workbench.importProcessing') : t('catalogs.workbench.importPreviewBtn')}
            icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-eye'}
            disabled={loading || unmappedCodeField}
            onClick={() => void handleDryRun()}
          />
        )}
        {step === 'preview' && result && result.errors.length === 0 && (
          <Button
            label={loading ? t('catalogs.workbench.importImporting') : t('catalogs.workbench.importConfirmBtn', { count: result.imported })}
            icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
            severity="success"
            disabled={loading}
            onClick={() => void handleExecute()}
          />
        )}
        {step === 'result' && (
          <Button
            label={t('catalogs.workbench.importDoneBtn')}
            icon="pi pi-check"
            onClick={onClose}
          />
        )}
      </div>
    </div>
  );

  return (
    <Dialog
      visible
      onHide={() => { if (!loading) onClose(); }}
      header={
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <i className="pi pi-upload" />
          {t('catalogs.workbench.importTitle')}
          <Tag value={catalogCode} severity="info" style={{ marginLeft: 8 }} />
        </span>
      }
      style={{ width: 700, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      {/* Step indicator */}
      <Steps
        model={stepModel}
        activeIndex={activeStepIndex}
        readOnly
        style={{ marginBottom: 24 }}
      />

      {error && (
        <Message severity="error" text={error} style={{ width: '100%', marginBottom: 16 }} />
      )}

      {/* ── Step 1: Upload ─────────────────────────────────────────────────────── */}
      {step === 'upload' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{
            border: '2px dashed #d1d5db',
            borderRadius: 10,
            padding: '32px 24px',
            textAlign: 'center',
            background: '#fafbfd',
          }}>
            <i className="pi pi-file-excel" style={{ fontSize: 36, color: '#9ca3af', marginBottom: 12, display: 'block' }} />
            <FileUpload
              ref={fileUploadRef}
              mode="basic"
              accept=".csv"
              auto={false}
              customUpload
              uploadHandler={handleFileSelect}
              chooseLabel={t('catalogs.workbench.importSelectFile')}
              onSelect={(e) => void handleFileSelect({ files: Array.from(e.files) })}
            />
            <p style={{ fontSize: 13, color: '#6b7280', marginTop: 12, marginBottom: 0 }}>
              {t('catalogs.workbench.importFileHint')}
            </p>
          </div>
        </div>
      )}

      {/* ── Step 2: Map columns ────────────────────────────────────────────────── */}
      {step === 'map' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ fontSize: 13, color: '#6b7280', margin: '0 0 4px' }}>
            {t('catalogs.workbench.importMapHint')}
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {mappedFields.map((field) => (
              <div key={field} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="import-map-label" style={{
                  fontSize: 13,
                  minWidth: 160,
                  fontWeight: field === 'code' ? 600 : 400,
                  color: field === 'code' ? '#111827' : '#374151',
                }}>
                  {fieldLabel(field)}
                </span>
                <Dropdown
                  value={columnMapping[field] ?? ''}
                  options={columnOptions}
                  onChange={(e) => setColumnMapping((prev) => ({ ...prev, [field]: e.value as string }))}
                  optionLabel="label"
                  optionValue="value"
                  style={{ flex: 1 }}
                  disabled={loading}
                  placeholder={t('catalogs.workbench.importSkipColumn')}
                />
              </div>
            ))}
          </div>

          {/* CSV preview */}
          {previewRows.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <p className="field-label" style={{ marginBottom: 6 }}>
                {t('catalogs.workbench.importPreviewFirstRows', { count: previewRows.length })}
              </p>
              <div style={{ fontSize: 11, overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: 6 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#f9fafb' }}>
                      {csvColumns.map((col) => (
                        <th key={col} style={{ border: '1px solid #e5e7eb', padding: '5px 8px', textAlign: 'left', fontWeight: 600, color: '#374151' }}>
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row, i) => (
                      <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                        {csvColumns.map((col) => (
                          <td key={col} style={{ border: '1px solid #e5e7eb', padding: '4px 8px', color: '#4b5563' }}>
                            {row[col]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Options */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 4 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: loading ? 'not-allowed' : 'pointer' }}>
              <Checkbox
                inputId="import-update-existing"
                checked={updateExisting}
                onChange={(e) => setUpdateExisting(!!e.checked)}
                disabled={loading}
              />
              <span>{t('catalogs.workbench.importUpdateExisting')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: loading ? 'not-allowed' : 'pointer' }}>
              <Checkbox
                inputId="import-ai-translate"
                checked={aiTranslate}
                onChange={(e) => setAiTranslate(!!e.checked)}
                disabled={loading}
              />
              <span>{t('catalogs.workbench.importAiTranslate')}</span>
            </label>
          </div>

          {aiTranslate && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
              <label className="field-label" style={{ margin: 0, minWidth: 130 }}>
                {t('catalogs.workbench.importSourceLang')}
              </label>
              <Dropdown
                value={sourceLang}
                options={localeOptions}
                onChange={(e) => setSourceLang(e.value as SupportedLocale)}
                optionLabel="label"
                optionValue="value"
                style={{ width: 200 }}
                disabled={loading}
              />
            </div>
          )}
        </div>
      )}

      {/* ── Step 3: Preview ────────────────────────────────────────────────────── */}
      {step === 'preview' && result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ flex: 1, textAlign: 'center', padding: '16px 12px', background: '#f0fdf4', borderRadius: 10, border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: '#166534' }}>{result.imported}</div>
              <div style={{ fontSize: 12, color: '#166534', marginTop: 2 }}>{t('catalogs.workbench.importWillImport')}</div>
            </div>
            <div style={{ flex: 1, textAlign: 'center', padding: '16px 12px', background: '#fffbeb', borderRadius: 10, border: '1px solid #fde68a' }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: '#92400e' }}>{result.skipped}</div>
              <div style={{ fontSize: 12, color: '#92400e', marginTop: 2 }}>{t('catalogs.workbench.importWillSkip')}</div>
            </div>
            <div style={{
              flex: 1,
              textAlign: 'center',
              padding: '16px 12px',
              background: result.errors.length > 0 ? '#fef2f2' : '#f0fdf4',
              borderRadius: 10,
              border: `1px solid ${result.errors.length > 0 ? '#fecaca' : '#bbf7d0'}`,
            }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: result.errors.length > 0 ? '#dc2626' : '#166534' }}>
                {result.errors.length}
              </div>
              <div style={{ fontSize: 12, color: result.errors.length > 0 ? '#dc2626' : '#166534', marginTop: 2 }}>
                {t('catalogs.workbench.importErrors')}
              </div>
            </div>
          </div>

          {result.warnings.length > 0 && (
            <div style={{ fontSize: 12, color: '#92400e', background: '#fffbeb', padding: '10px 12px', borderRadius: 8, border: '1px solid #fde68a' }}>
              {result.warnings.map((w, i) => (
                <div key={i} style={{ marginBottom: i < result.warnings.length - 1 ? 4 : 0 }}>
                  <i className="pi pi-exclamation-triangle" style={{ marginRight: 6 }} />
                  {`Row ${w.row}: ${w.message}`}
                </div>
              ))}
            </div>
          )}

          {result.errors.length > 0 && (
            <div style={{ fontSize: 12, color: '#dc2626', background: '#fef2f2', padding: '10px 12px', borderRadius: 8, border: '1px solid #fecaca' }}>
              {result.errors.map((e, i) => (
                <div key={i} style={{ marginBottom: i < result.errors.length - 1 ? 4 : 0 }}>
                  <i className="pi pi-times-circle" style={{ marginRight: 6 }} />
                  {`Row ${e.row}: ${e.message}`}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Step 4: Result ─────────────────────────────────────────────────────── */}
      {step === 'result' && result && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '16px 0' }}>
          <i
            className={`pi ${result.success ? 'pi-check-circle' : 'pi-exclamation-triangle'}`}
            style={{ fontSize: 48, color: result.success ? '#16a34a' : '#f59e0b' }}
          />
          <div style={{ fontSize: 18, fontWeight: 600, color: '#111827' }}>
            {result.success ? t('catalogs.workbench.importSuccessTitle') : t('catalogs.workbench.importPartialTitle')}
          </div>
          <div style={{ fontSize: 13, color: '#6b7280' }}>
            {t('catalogs.workbench.importSummary', {
              imported: result.imported,
              skipped: result.skipped,
              errors: result.errors.length,
            })}
          </div>
          {result.errors.length > 0 && (
            <div style={{ fontSize: 12, color: '#dc2626', background: '#fef2f2', padding: '10px 12px', borderRadius: 8, border: '1px solid #fecaca', width: '100%' }}>
              {result.errors.map((e, i) => (
                <div key={i} style={{ marginBottom: i < result.errors.length - 1 ? 4 : 0 }}>
                  <i className="pi pi-times-circle" style={{ marginRight: 6 }} />
                  {`Row ${e.row}: ${e.message}`}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
