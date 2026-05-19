'use client';

import { useState, useRef, type FormEvent } from 'react';
import { executeImport, getImportTemplateFile, type ImportResult } from '@/lib/api/catalog-import';
import { LOCALE_CONFIG, type Locale } from '@/hooks/useCatalogTranslation';

const SUPPORTED_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'];

interface CatalogImportDialogProps {
  catalogId: string;
  catalogCode: string;
  onClose: () => void;
  onImported: () => void;
}

export function CatalogImportDialog({ catalogId, catalogCode, onClose, onImported }: CatalogImportDialogProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<'upload' | 'map' | 'preview' | 'result'>('upload');
  const [csvContent, setCsvContent] = useState('');
  const [csvColumns, setCsvColumns] = useState<string[]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [previewRows, setPreviewRows] = useState<Record<string, string>[]>([]);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [aiTranslate, setAiTranslate] = useState(true);
  const [sourceLang, setSourceLang] = useState('es');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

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
        setError('CSV file is empty or has no data rows');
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
          if (new RegExp(`^label_${locale}$`, 'i').test(trimmed) ||
              new RegExp(`^${locale}_label$`, 'i').test(trimmed) ||
              new RegExp(`^name_${locale}$`, 'i').test(trimmed)) {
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
      setError(e instanceof Error ? e.message : 'Failed to parse CSV');
    }
  };

  const handleMappingChange = (field: string, value: string) => {
    setColumnMapping((prev) => ({ ...prev, [field]: value }));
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
      setError(e instanceof Error ? e.message : 'Import failed');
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
      setError(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  const mappedFields = ['code', 'sort_order', 'active', 'parent_code', ...SUPPORTED_LOCALES.map((l) => `label_${l}`)];
  const unmappedFields = mappedFields.filter((f) => {
    const v = columnMapping[f];
    return !v || !csvColumns.includes(v);
  });

  const fieldLabel = (field: string): string => {
    if (field === 'code') return 'Code *';
    if (field === 'sort_order') return 'Sort order';
    if (field === 'active') return 'Active';
    if (field === 'parent_code') return 'Parent code';
    if (field.startsWith('label_')) {
      const locale = field.replace('label_', '') as Locale;
      return `Label (${LOCALE_CONFIG[locale]?.label ?? locale})`;
    }
    return field;
  };

  const modalOverlay: React.CSSProperties = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 1000,
  };

  const modalStyle: React.CSSProperties = {
    background: '#fff', borderRadius: 'var(--radius)', padding: 24,
    maxWidth: 680, width: '90%', maxHeight: '85vh', overflow: 'auto',
    boxShadow: '0 4px 24px rgba(0,0,0,0.15)',
  };

  return (
    <div style={modalOverlay} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={modalStyle}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Import Items — {catalogCode}</h2>
          <div style={{ flex: 1 }} />
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--color-muted)' }}>✕</button>
        </div>

        {/* Step indicator */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 20, fontSize: 12 }}>
          {['Upload CSV', 'Map columns', 'Preview', 'Result'].map((s, i) => {
            const steps = ['upload', 'map', 'preview', 'result'];
            const idx = steps.indexOf(step);
            return (
              <div key={s} style={{
                padding: '4px 12px', borderRadius: 12,
                background: i <= idx ? 'var(--color-primary)' : '#f3f4f6',
                color: i <= idx ? 'var(--color-primary-fg, #fff)' : 'var(--color-muted)',
              }}>{s}</div>
            );
          })}
        </div>

        {error && (
          <div style={{ color: '#dc2626', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', marginBottom: 16 }}>{error}</div>
        )}

        {step === 'upload' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ border: '2px dashed var(--color-border)', borderRadius: 'var(--radius)', padding: 32, textAlign: 'center' }}>
              <input ref={fileInputRef} type="file" accept=".csv" onChange={handleFileUpload} style={{ display: 'none' }} />
              <button type="button" onClick={() => fileInputRef.current?.click()} style={{ background: 'var(--color-primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', padding: '10px 20px', fontSize: 14, fontWeight: 500, cursor: 'pointer' }}>
                Select CSV file
              </button>
              <p style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 12 }}>
                CSV must have headers. Supported columns: code, label_es, label_en, label_fr, etc.
              </p>
            </div>
            <button type="button" onClick={getImportTemplateFile} style={{ background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, cursor: 'pointer' }}>
              Download template CSV
            </button>
          </div>
        )}

        {step === 'map' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--color-muted)', margin: 0 }}>
              Map your CSV columns to system fields:
            </p>
            {mappedFields.map((field) => (
              <div key={field} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13, minWidth: 140, fontWeight: field === 'code' ? 600 : 400 }}>{fieldLabel(field)}</span>
                <select
                  value={columnMapping[field] ?? ''}
                  onChange={(e) => handleMappingChange(field, e.target.value)}
                  style={{ flex: 1, border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '6px 8px', fontSize: 13 }}
                >
                  <option value="">(skip column)</option>
                  {csvColumns.map((col) => (
                    <option key={col} value={col}>{col}</option>
                  ))}
                </select>
              </div>
            ))}

            {previewRows.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-muted)', marginBottom: 4 }}>Preview (first {previewRows.length} rows):</p>
                <div style={{ fontSize: 11, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        {csvColumns.map((col) => <th key={col} style={{ border: '1px solid var(--color-border)', padding: '4px 6px', textAlign: 'left' }}>{col}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, i) => (
                        <tr key={i}>
                          {csvColumns.map((col) => <td key={col} style={{ border: '1px solid var(--color-border)', padding: '4px 6px' }}>{row[col]}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 13 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} />
                Update existing items
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <input type="checkbox" checked={aiTranslate} onChange={(e) => setAiTranslate(e.target.checked)} />
                AI-translate missing languages
              </label>
            </div>

            {aiTranslate && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <span>Source language:</span>
                <select value={sourceLang} onChange={(e) => setSourceLang(e.target.value)} style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '4px 8px', fontSize: 13 }}>
                  {SUPPORTED_LOCALES.map((l) => (
                    <option key={l} value={l}>{LOCALE_CONFIG[l as Locale]?.flag} {LOCALE_CONFIG[l as Locale]?.label ?? l}</option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" onClick={() => setStep('upload')} style={{ background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, cursor: 'pointer' }}>Back</button>
              <button type="button" onClick={handleDryRun} disabled={loading || unmappedFields.includes('code')} style={{ background: 'var(--color-primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>
                {loading ? 'Processing…' : 'Preview import'}
              </button>
            </div>
          </div>
        )}

        {step === 'preview' && result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{ flex: 1, textAlign: 'center', padding: 12, background: '#f0fdf4', borderRadius: 'var(--radius)' }}>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#166534' }}>{result.imported}</div>
                <div style={{ fontSize: 12, color: '#166534' }}>Will import</div>
              </div>
              <div style={{ flex: 1, textAlign: 'center', padding: 12, background: '#fffbeb', borderRadius: 'var(--radius)' }}>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#92400e' }}>{result.skipped}</div>
                <div style={{ fontSize: 12, color: '#92400e' }}>Will skip</div>
              </div>
              <div style={{ flex: 1, textAlign: 'center', padding: 12, background: result.errors.length > 0 ? '#fef2f2' : '#f0fdf4', borderRadius: 'var(--radius)' }}>
                <div style={{ fontSize: 24, fontWeight: 700, color: result.errors.length > 0 ? '#dc2626' : '#166534' }}>{result.errors.length}</div>
                <div style={{ fontSize: 12, color: result.errors.length > 0 ? '#dc2626' : '#166534' }}>Errors</div>
              </div>
            </div>

            {result.warnings.length > 0 && (
              <div style={{ fontSize: 12, color: '#92400e', background: '#fffbeb', padding: '8px 10px', borderRadius: 'var(--radius)' }}>
                {result.warnings.map((w, i) => <div key={i}>⚠ Row {w.row}: {w.message}</div>)}
              </div>
            )}

            {result.errors.length > 0 && (
              <div style={{ fontSize: 12, color: '#dc2626', background: '#fef2f2', padding: '8px 10px', borderRadius: 'var(--radius)' }}>
                {result.errors.map((e, i) => <div key={i}>✕ Row {e.row}: {e.message}</div>)}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setStep('map')} style={{ background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, cursor: 'pointer' }}>Back</button>
              {result.errors.length === 0 && (
                <button type="button" onClick={handleExecute} disabled={loading} style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>
                  {loading ? 'Importing…' : `Import ${result.imported} items`}
                </button>
              )}
            </div>
          </div>
        )}

        {step === 'result' && result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ textAlign: 'center', padding: 20 }}>
              {result.success ? (
                <div style={{ fontSize: 40, marginBottom: 8 }}>✅</div>
              ) : (
                <div style={{ fontSize: 40, marginBottom: 8 }}>⚠️</div>
              )}
              <div style={{ fontSize: 18, fontWeight: 600 }}>
                {result.success ? 'Import completed' : 'Import completed with errors'}
              </div>
              <div style={{ fontSize: 13, color: 'var(--color-muted)', marginTop: 4 }}>
                {result.imported} imported, {result.skipped} skipped, {result.errors.length} errors
              </div>
            </div>

            {result.errors.length > 0 && (
              <div style={{ fontSize: 12, color: '#dc2626', background: '#fef2f2', padding: '8px 10px', borderRadius: 'var(--radius)' }}>
                {result.errors.map((e, i) => <div key={i}>✕ Row {e.row}: {e.message}</div>)}
              </div>
            )}

            <button type="button" onClick={onClose} style={{ background: 'var(--color-primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' }}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
