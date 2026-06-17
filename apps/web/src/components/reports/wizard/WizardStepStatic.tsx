'use client';
// [WIZ-EPIC]
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { ToggleButton } from 'primereact/togglebutton';
import type { WizardColumn, WizardData } from './wizard.types';

// ── Helpers ───────────────────────────────────────────────────────────────────

function inferColumnType(values: unknown[]): WizardColumn['type'] {
  const sample = values.filter((v) => v !== null && v !== undefined && v !== '').slice(0, 10);
  if (sample.length === 0) return 'text';
  const dateRe = /^\d{4}-\d{2}-\d{2}$|^\d{2}\/\d{2}\/\d{4}$/;
  if (sample.every((v) => dateRe.test(String(v)))) return 'date';
  if (sample.every((v) => !Number.isNaN(Number(v)))) return 'number';
  return 'text';
}

function rowsToColumns(rows: Record<string, unknown>[]): WizardColumn[] {
  if (rows.length === 0) return [];
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return keys.map((key) => ({
    key,
    label: key,
    type: inferColumnType(rows.map((r) => r[key])),
    visible: true,
  }));
}

// ── JSON Tab ─────────────────────────────────────────────────────────────────

interface JsonTabProps {
  rawJson: string;
  onChange: (val: string) => void;
  onParsed: (rows: Record<string, unknown>[], columns: WizardColumn[]) => void;
}

function JsonTab({ rawJson, onChange, onParsed }: JsonTabProps) {
  const t = useTranslations('reports.wizard.static');
  const [status, setStatus] = useState<'idle' | 'ok' | 'warn' | 'error'>('idle');
  const [statusMsg, setStatusMsg] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!rawJson.trim()) { setStatus('idle'); setStatusMsg(''); return; }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      try {
        const parsed = JSON.parse(rawJson) as unknown;
        if (!Array.isArray(parsed)) {
          setStatus('warn');
          setStatusMsg(t('jsonMustBeArray'));
          return;
        }
        const rows = parsed as Record<string, unknown>[];
        const cols = rowsToColumns(rows);
        setStatus('ok');
        setStatusMsg(t('recordsDetected', { rows: rows.length, columns: cols.length }));
        onParsed(rows, cols);
      } catch (e) {
        setStatus('error');
        setStatusMsg((e as Error).message ?? t('jsonInvalid'));
      }
    }, 500);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [rawJson]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleFormat() {
    try {
      const pretty = JSON.stringify(JSON.parse(rawJson) as unknown, null, 2);
      onChange(pretty);
    } catch { /* already invalid */ }
  }

  const statusColor = status === 'ok' ? 'var(--color-success, #16a34a)' : status === 'warn' ? 'var(--color-warning, #f59e0b)' : 'var(--color-danger, #dc2626)';
  const statusIcon = status === 'ok' ? 'pi-check-circle' : status === 'warn' ? 'pi-exclamation-triangle' : 'pi-times-circle';

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        <Button label={t('format')} icon="pi pi-code" text size="small" disabled={!rawJson.trim()} onClick={handleFormat} />
        <Button label={t('clear')} icon="pi pi-trash" text severity="danger" size="small" disabled={!rawJson.trim()} onClick={() => { onChange(''); setStatus('idle'); setStatusMsg(''); }} />
      </div>

      {/* Editor */}
      <textarea
        value={rawJson}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('jsonPlaceholder')}
        spellCheck={false}
        style={{
          width: '100%',
          minHeight: 200,
          fontFamily: 'monospace',
          fontSize: 12,
          lineHeight: 1.5,
          padding: '10px 12px',
          border: `1px solid ${status === 'error' ? '#fca5a5' : 'var(--color-border, #e5e7eb)'}`,
          borderRadius: 8,
          resize: 'vertical',
          outline: 'none',
          background: 'var(--color-surface-2, #f9fafb)',
          boxSizing: 'border-box',
        }}
      />

      {/* Status */}
      {status !== 'idle' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: statusColor }}>
          <i className={`pi ${statusIcon}`} style={{ fontSize: 13 }} />
          <span>{statusMsg}</span>
        </div>
      )}
    </div>
  );
}

// ── File Tab ──────────────────────────────────────────────────────────────────

interface InteractivePreviewProps {
  columns: WizardColumn[];
  rows: Record<string, unknown>[];
  totalRows: number;
  onDeleteRow: (index: number) => void;
  onDeleteColumn: (key: string) => void;
  onRenameColumn: (key: string, newLabel: string) => void;
}

function InteractivePreview({
  columns,
  rows,
  totalRows,
  onDeleteRow,
  onDeleteColumn,
  onRenameColumn,
}: InteractivePreviewProps) {
  const t = useTranslations('reports.wizard.static');
  const displayRows = rows.slice(0, 15); // Show first 15 rows for preview editing

  return (
    <div className="flex flex-col gap-2 mt-4">
      <div className="flex justify-between items-center text-xs text-[var(--color-muted)]">
        <span>
          {t.rich('previewHint', {
            x: (chunks) => <span className="text-[var(--color-danger)] font-bold">{chunks}</span>,
          })}
        </span>
        <span className="font-semibold text-[var(--color-fg)]">
          {t('colsByRows', { columns: columns.length, rows: rows.length })}
        </span>
      </div>

      <div style={{ overflowX: 'auto', border: '1px solid var(--color-border, #e5e7eb)', borderRadius: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: 'var(--color-surface-2, #f9fafb)' }}>
              {/* Row delete header */}
              <th style={{ padding: '8px 10px', width: 40, borderBottom: '1px solid var(--color-border, #e5e7eb)', textAlign: 'center' }}>
                <i className="pi pi-cog" style={{ color: 'var(--color-faint, #9ca3af)', fontSize: 11 }} />
              </th>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={{
                    padding: '6px 10px',
                    textAlign: 'left',
                    fontWeight: 600,
                    color: 'var(--color-fg, #111827)',
                    borderBottom: '1px solid var(--color-border, #e5e7eb)',
                    borderRight: '1px solid var(--color-surface-raised, #f3f4f6)',
                    whiteSpace: 'nowrap',
                    minWidth: 120,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <input
                      type="text"
                      value={col.label}
                      onChange={(e) => onRenameColumn(col.key, e.target.value)}
                      style={{
                        border: '1px solid transparent',
                        background: 'transparent',
                        fontWeight: 600,
                        fontSize: 12,
                        color: 'var(--color-fg, #111827)',
                        padding: '2px 4px',
                        borderRadius: 4,
                        width: '100%',
                        outline: 'none',
                        transition: 'all 0.15s',
                      }}
                      onFocus={(e) => {
                        e.target.style.border = '1px solid var(--color-primary, #2563eb)';
                        e.target.style.background = 'var(--color-surface, #fff)';
                      }}
                      onBlur={(e) => {
                        e.target.style.border = '1px solid transparent';
                        e.target.style.background = 'transparent';
                      }}
                      title={t('editColumnName')}
                    />
                    <button
                      type="button"
                      onClick={() => onDeleteColumn(col.key)}
                      style={{
                        border: 'none',
                        background: 'none',
                        cursor: 'pointer',
                        color: 'var(--color-faint, #9ca3af)',
                        padding: '2px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '50%',
                        transition: 'all 0.15s',
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--color-danger, #dc2626)'; e.currentTarget.style.background = '#fee2e2'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--color-faint, #9ca3af)'; e.currentTarget.style.background = 'none'; }}
                      title={t('deleteColumn')}
                    >
                      <i className="pi pi-times" style={{ fontSize: 9, fontWeight: 'bold' }} />
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row, ri) => (
              <tr
                key={ri}
                style={{ background: ri % 2 === 1 ? 'var(--color-surface-2, #f9fafb)' : 'var(--color-surface, #fff)', transition: 'background 0.15s' }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-surface-raised, #f3f4f6)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = ri % 2 === 1 ? 'var(--color-surface-2, #f9fafb)' : 'var(--color-surface, #fff)'; }}
              >
                {/* Delete action cell */}
                <td style={{ padding: '4px 10px', textAlign: 'center', borderBottom: '1px solid var(--color-surface-raised, #f3f4f6)', borderRight: '1px solid var(--color-surface-raised, #f3f4f6)' }}>
                  <button
                    type="button"
                    onClick={() => onDeleteRow(ri)}
                    style={{
                      border: 'none',
                      background: 'none',
                      cursor: 'pointer',
                      color: 'var(--color-faint, #9ca3af)',
                      padding: '4px',
                      borderRadius: 4,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.15s',
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--color-danger, #dc2626)'; e.currentTarget.style.background = '#fee2e2'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--color-faint, #9ca3af)'; e.currentTarget.style.background = 'none'; }}
                    title={t('deleteRow')}
                  >
                    <i className="pi pi-trash" style={{ fontSize: 10 }} />
                  </button>
                </td>
                {columns.map((col) => {
                  const val = row[col.key];
                  return (
                    <td
                      key={col.key}
                      style={{
                        padding: '6px 10px',
                        borderBottom: '1px solid var(--color-surface-raised, #f3f4f6)',
                        borderRight: '1px solid var(--color-surface-raised, #f3f4f6)',
                        color: 'var(--color-muted, #6b7280)',
                        maxWidth: 200,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        textAlign: col.type === 'number' || col.type === 'currency' ? 'right' : 'left',
                      }}
                    >
                      {val === null || val === undefined ? (
                        <span className="text-[var(--color-faint)] italic">—</span>
                      ) : typeof val === 'boolean' ? (
                        val ? '✓' : '✗'
                      ) : (
                        String(val)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface FileTabProps {
  data: WizardData;
  onParsed: (rows: Record<string, unknown>[], columns: WizardColumn[], meta: { fileName: string; sheetName: string; sheets: string[]; totalRows: number }) => void;
}

function FileTab({ data, onParsed }: FileTabProps) {
  const t = useTranslations('reports.wizard.static');
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheets, setSheets] = useState<string[]>(data.staticConfig?.sheetName ? [data.staticConfig.sheetName] : []);
  const [selectedSheet, setSelectedSheet] = useState<string>(data.staticConfig?.sheetName ?? '');
  const [fileName, setFileName] = useState(data.staticConfig?.fileName ?? '');
  
  // Only seed from the shared wizard data when it actually came from a FILE
  // (source === 'csv'). Otherwise the JSON tab's parsed rows would leak into the
  // import preview — the two sources are mutually exclusive.
  const seededFromFile = data.staticConfig?.source === 'csv';
  const seedRows = seededFromFile ? (data.rawData ?? []) : [];
  const seedColumns = seededFromFile ? (data.columns ?? []) : [];
  const seedTotal = seededFromFile ? (data.rawData?.length ?? 0) : 0;

  // Interactive data state
  const [rows, setRows] = useState<Record<string, unknown>[]>(seedRows);
  const [columns, setColumns] = useState<WizardColumn[]>(seedColumns);
  const [totalRows, setTotalRows] = useState(seedTotal);
  const [useHeader, setUseHeader] = useState(true);

  // Original parsed backup for resetting
  const [originalRows, setOriginalRows] = useState<Record<string, unknown>[]>(seedRows);
  const [originalColumns, setOriginalColumns] = useState<WizardColumn[]>(seedColumns);
  const [originalTotalRows, setOriginalTotalRows] = useState(seedTotal);

  const fileRef = useRef<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const metaRef = useRef<{ fileName: string; sheetName: string; sheets: string[] }>({
    fileName: data.staticConfig?.fileName ?? '',
    sheetName: data.staticConfig?.sheetName ?? '',
    sheets: data.staticConfig?.sheetName ? [data.staticConfig.sheetName] : [],
  });

  async function parseFile(file: File, sheet?: string) {
    setLoading(true);
    setError(null);
    const form = new FormData();
    form.append('file', file);
    if (sheet) form.append('sheet', sheet);

    try {
      const res = await fetch('/api/reports/wizard/csv-parse', { method: 'POST', body: form, credentials: 'include' });
      if (!res.ok) {
        let errMsg = t('errorWithStatus', { status: res.status });
        try {
          const resData = (await res.json()) as { error?: string | { message?: string; code?: string } };
          if (resData.error) {
            if (typeof resData.error === 'string') {
              errMsg = resData.error;
            } else if (typeof resData.error === 'object' && resData.error !== null) {
              errMsg = resData.error.message || resData.error.code || JSON.stringify(resData.error);
            }
          }
        } catch {
          // ignore parse error, fallback to default
        }
        throw new Error(errMsg);
      }
      const parsedData = await res.json() as { sheets: string[]; selectedSheet: string; columns: string[]; rows: Record<string, unknown>[]; totalRows: number; warnings?: string[] };
      setSheets(parsedData.sheets);
      setSelectedSheet(parsedData.selectedSheet);
      setFileName(file.name);
      setTotalRows(parsedData.totalRows);

      const parsedRows = parsedData.rows;
      const cols = rowsToColumns(parsedRows);
      
      setRows(parsedRows);
      setColumns(cols);
      
      // Store originals for reset
      setOriginalRows(parsedRows);
      setOriginalColumns(cols);
      setOriginalTotalRows(parsedData.totalRows);
      setUseHeader(true);

      metaRef.current = { fileName: file.name, sheetName: parsedData.selectedSheet, sheets: parsedData.sheets };

      onParsed(parsedRows, cols, { fileName: file.name, sheetName: parsedData.selectedSheet, sheets: parsedData.sheets, totalRows: parsedData.totalRows });
    } catch (e) {
      if (e instanceof Error) {
        setError(e.message);
      } else {
        setError(String(e));
      }
    } finally {
      setLoading(false);
    }
  }

  function handleFile(file: File) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['csv', 'xlsx', 'xls'].includes(ext)) { setError(t('unsupportedFormat')); return; }
    if (file.size > 10 * 1024 * 1024) { setError(t('fileTooLarge')); return; }
    fileRef.current = file;
    void parseFile(file);
  }

  function handleSheetChange(sheet: string) {
    setSelectedSheet(sheet);
    if (fileRef.current) void parseFile(fileRef.current, sheet);
  }

  const handleDeleteRow = (ri: number) => {
    const newRows = rows.filter((_, idx) => idx !== ri);
    setRows(newRows);
    setTotalRows(newRows.length);
    onParsed(newRows, columns, { ...metaRef.current, totalRows: newRows.length });
  };

  const handleDeleteColumn = (colKey: string) => {
    const newCols = columns.filter((c) => c.key !== colKey);
    const newRows = rows.map((row) => {
      const { [colKey]: _, ...rest } = row;
      return rest;
    });
    setColumns(newCols);
    setRows(newRows);
    onParsed(newRows, newCols, { ...metaRef.current, totalRows: newRows.length });
  };

  const handleRenameColumn = (colKey: string, newLabel: string) => {
    const newCols = columns.map((c) => (c.key === colKey ? { ...c, label: newLabel } : c));
    setColumns(newCols);
    onParsed(rows, newCols, { ...metaRef.current, totalRows: rows.length });
  };

  const handleReset = () => {
    setRows(originalRows);
    setColumns(originalColumns);
    setTotalRows(originalTotalRows);
    setUseHeader(true);
    onParsed(originalRows, originalColumns, { ...metaRef.current, totalRows: originalTotalRows });
  };

  const handleToggleHeader = (checked: boolean) => {
    if (checked === useHeader) return;
    setUseHeader(checked);

    if (!checked) {
      // Turn header OFF:
      // 1. Create generic col_X columns
      // 2. Prepend a new row where the values are the old header labels
      const oldCols = [...columns];
      const newCols: WizardColumn[] = oldCols.map((col, idx) => ({
        key: `col_${idx + 1}`,
        label: t('columnLabel', { index: idx + 1 }),
        type: 'text',
        visible: true,
      }));

      const headerRow: Record<string, unknown> = {};
      oldCols.forEach((col, idx) => {
        headerRow[`col_${idx + 1}`] = col.label;
      });

      const newRows = [
        headerRow,
        ...rows.map((row) => {
          const newRow: Record<string, unknown> = {};
          oldCols.forEach((col, idx) => {
            newRow[`col_${idx + 1}`] = row[col.key];
          });
          return newRow;
        }),
      ];

      setColumns(newCols);
      setRows(newRows);
      setTotalRows(newRows.length);
      onParsed(newRows, newCols, { ...metaRef.current, totalRows: newRows.length });
    } else {
      // Turn header ON:
      // 1. Take row 0 as header labels
      // 2. Slice row 0 from rows
      if (rows.length === 0) return;
      const firstRow = rows[0];
      const oldCols = [...columns];

      const newCols: WizardColumn[] = oldCols.map((col) => {
        const val = firstRow ? String(firstRow[col.key] ?? '').trim() : '';
        return {
          key: val ? val.toLowerCase().replace(/[^a-z0-9_-]/g, '_') : col.key,
          label: val || col.label,
          type: 'text',
          visible: true,
        };
      });

      const newRows = rows.slice(1).map((row) => {
        const newRow: Record<string, unknown> = {};
        oldCols.forEach((col, idx) => {
          const newKey = newCols[idx]?.key ?? col.key;
          newRow[newKey] = row[col.key];
        });
        return newRow;
      });

      setColumns(newCols);
      setRows(newRows);
      setTotalRows(newRows.length);
      onParsed(newRows, newCols, { ...metaRef.current, totalRows: newRows.length });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Dropzone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
        onClick={() => inputRef.current?.click()}
        style={{
          border: `2px dashed ${dragOver ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e5e7eb)'}`,
          borderRadius: 10,
          padding: '28px 20px',
          textAlign: 'center',
          cursor: 'pointer',
          background: dragOver ? 'color-mix(in srgb, var(--color-primary) 14%, var(--color-surface, #fff))' : 'var(--color-surface-2, #f9fafb)',
          transition: 'all 0.15s ease',
        }}
      >
        <input ref={inputRef} type="file" accept=".csv,.xlsx,.xls" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        <i className="pi pi-upload" style={{ fontSize: 28, color: 'var(--color-muted, #6b7280)', marginBottom: 8, display: 'block' }} />
        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--color-fg, #111827)' }}>
          {fileName || t('dropzonePrompt')}
        </div>
        <div style={{ fontSize: 12, color: 'var(--color-faint, #9ca3af)', marginTop: 4 }}>{t('dropzoneFormats')}</div>
      </div>

      {error && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--color-danger, #dc2626)' }}>
          <i className="pi pi-times-circle" />
          <span>{error}</span>
        </div>
      )}

      {/* Sheet selector */}
      {sheets.length > 1 && (
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium">{t('sheet')}</label>
          <Dropdown
            value={selectedSheet}
            options={sheets.map((s) => ({ label: s, value: s }))}
            onChange={(e) => handleSheetChange(e.value as string)}
            style={{ width: '100%' }}
            disabled={loading}
          />
        </div>
      )}

      {/* Header controls & reset */}
      {fileName && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ToggleButton
            checked={useHeader}
            onChange={(e) => handleToggleHeader(e.value)}
            onLabel={t('firstRowIsHeader')}
            offLabel={t('noHeader')}
            pt={{ box: { style: { fontSize: 12, padding: '4px 10px' } } }}
          />
          <Button
            label={t('resetOriginal')}
            icon="pi pi-refresh"
            outlined
            severity="secondary"
            size="small"
            onClick={handleReset}
            style={{ fontSize: 12, padding: '4px 10px' }}
            disabled={loading}
          />
        </div>
      )}

      {/* Interactive Editor Table */}
      {rows.length > 0 && !loading && (
        <InteractivePreview
          columns={columns}
          rows={rows}
          totalRows={totalRows}
          onDeleteRow={handleDeleteRow}
          onDeleteColumn={handleDeleteColumn}
          onRenameColumn={handleRenameColumn}
        />
      )}

      {loading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 0', gap: 8, color: 'var(--color-muted, #6b7280)' }}>
          <i className="pi pi-spin pi-spinner" style={{ fontSize: 18 }} />
          <span style={{ fontSize: 13 }}>{t('processingFile')}</span>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
}

export function WizardStepStatic({ data, onUpdate }: Props) {
  const t = useTranslations('reports.wizard.static');
  const [tab, setTab] = useState<'json' | 'file'>(data.staticConfig?.source === 'csv' ? 'file' : 'json');

  const rawJson = data.staticConfig?.rawJson ?? '';

  // JSON mode owns only `source` + `rawJson`. Dropping fileName/sheetName keeps
  // the source unambiguous so the File tab never seeds from JSON-sourced data.
  const handleJsonChange = useCallback((val: string) => {
    onUpdate({ staticConfig: { source: 'json', rawJson: val } });
  }, [onUpdate]);

  const handleJsonParsed = useCallback((rows: Record<string, unknown>[], columns: WizardColumn[]) => {
    onUpdate({ rawData: rows, columns, staticConfig: { source: 'json', rawJson: data.staticConfig?.rawJson ?? '' } });
  }, [data.staticConfig, onUpdate]);

  const handleFileParsed = useCallback(
    (rows: Record<string, unknown>[], columns: WizardColumn[], meta: { fileName: string; sheetName: string; sheets: string[]; totalRows: number }) => {
      onUpdate({
        rawData: rows,
        columns,
        staticConfig: { source: 'csv', fileName: meta.fileName, sheetName: meta.sheetName },
      });
    },
    [onUpdate],
  );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('title')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">{t('subtitle')}</p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border, #e5e7eb)', gap: 0 }}>
        {(['json', 'file'] as const).map((tabKey) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => setTab(tabKey)}
            style={{
              padding: '8px 18px',
              fontSize: 13,
              fontWeight: tab === tabKey ? 600 : 400,
              color: tab === tabKey ? 'var(--color-primary, #2563eb)' : 'var(--color-muted, #6b7280)',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              borderBottom: `2px solid ${tab === tabKey ? 'var(--color-primary, #2563eb)' : 'transparent'}`,
              background: 'none',
              cursor: 'pointer',
              transition: 'all 0.15s',
              marginBottom: -1,
            }}
          >
            <i className={`pi ${tabKey === 'json' ? 'pi-code' : 'pi-file-import'}`} style={{ marginRight: 6 }} />
            {tabKey === 'json' ? t('tabPasteJson') : t('tabImportFile')}
          </button>
        ))}
      </div>

      {tab === 'json' && (
        <JsonTab rawJson={rawJson} onChange={handleJsonChange} onParsed={handleJsonParsed} />
      )}
      {tab === 'file' && (
        <FileTab data={data} onParsed={handleFileParsed} />
      )}
    </div>
  );
}
