// [WIZ-EPIC]
'use client';
import React, { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { DataPreview } from './shared/DataPreview';
import { WIZARD_PREVIEW_BTN_ID, type WizardColumn, type WizardData } from './wizard.types';

// ── Types and Helper structures ────────────────────────────────────────────────

interface KeyValRow {
  id: string;
  key: string;
  value: string;
}

interface PreviewResult {
  rows: Record<string, unknown>[];
  totalRows: number;
  columns: string[];
  error?: string;
  statusCode?: number;
}

function inferType(values: unknown[]): WizardColumn['type'] {
  const sample = values.filter((v) => v !== null && v !== undefined && v !== '').slice(0, 10);
  if (sample.length === 0) return 'text';
  const dateRe = /^\d{4}-\d{2}-\d{2}T|^\d{4}-\d{2}-\d{2}$/;
  if (sample.every((v) => dateRe.test(String(v)))) return 'date';
  if (sample.every((v) => !Number.isNaN(Number(v)))) return 'number';
  if (sample.every((v) => typeof v === 'boolean')) return 'boolean';
  return 'text';
}

function buildColumns(keys: string[], rows: Record<string, unknown>[]): WizardColumn[] {
  return keys.map((key) => ({
    key,
    label: key,
    type: inferType(rows.map((r) => r[key])),
    visible: true,
  }));
}

function recordToList(rec?: Record<string, string>): KeyValRow[] {
  if (!rec) return [];
  return Object.entries(rec).map(([k, v]) => ({
    id: Math.random().toString(),
    key: k,
    value: v,
  }));
}

function listToRecord(list: KeyValRow[]): Record<string, string> {
  const rec: Record<string, string> = {};
  for (const item of list) {
    if (item.key.trim()) {
      rec[item.key.trim()] = item.value;
    }
  }
  return rec;
}

// ── Key Value Editor Sub-component ───────────────────────────────────────────

function KeyValEditor({
  list,
  onChange,
  placeholderKey,
  placeholderVal,
  addButtonLabel,
}: {
  list: KeyValRow[];
  onChange: (newList: KeyValRow[]) => void;
  placeholderKey: string;
  placeholderVal: string;
  addButtonLabel: string;
}) {
  const rows = list.length > 0 ? list : [{ id: Math.random().toString(), key: '', value: '' }];

  function setRow(id: string, key: string, value: string) {
    onChange(rows.map((r) => (r.id === id ? { ...r, key, value } : r)));
  }

  function addRow() {
    onChange([...rows, { id: Math.random().toString(), key: '', value: '' }]);
  }

  function removeRow(id: string) {
    onChange(rows.filter((r) => r.id !== id));
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        {rows.map((r) => (
          <div key={r.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <InputText
              value={r.key}
              onChange={(e) => setRow(r.id, e.target.value, r.value)}
              placeholder={placeholderKey}
              style={{ flex: 1, height: 30, fontSize: 12, padding: '0 8px' }}
            />
            <InputText
              value={r.value}
              onChange={(e) => setRow(r.id, r.key, e.target.value)}
              placeholder={placeholderVal}
              style={{ flex: 1, height: 30, fontSize: 12, padding: '0 8px' }}
            />
            <button
              type="button"
              onClick={() => removeRow(r.id)}
              disabled={rows.length === 1 && !r.key && !r.value}
              style={{
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                color: 'var(--color-danger, #dc2626)',
                padding: '0 4px',
                opacity: rows.length === 1 && !r.key && !r.value ? 0.3 : 1,
              }}
            >
              <i className="pi pi-times" style={{ fontSize: 11 }} />
            </button>
          </div>
        ))}
      </div>
      <Button
        label={addButtonLabel}
        text
        size="small"
        style={{ fontSize: 12, alignSelf: 'flex-start', padding: '4px 8px' }}
        onClick={addRow}
      />
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
}

export function WizardStepRest({ data, onUpdate }: Props) {
  const t = useTranslations('reports.wizard.rest');
  const cfg = data.restConfig;

  const [url, setUrl] = useState(cfg?.url ?? '');
  const [method, setMethod] = useState<'GET' | 'POST'>(cfg?.method ?? 'GET');
  const [body, setBody] = useState(cfg?.body ?? '');

  const [headersList, setHeadersList] = useState<KeyValRow[]>(() => recordToList(cfg?.headers));
  const [paramsList, setParamsList] = useState<KeyValRow[]>(() => recordToList(cfg?.params));

  const [headersExpanded, setHeadersExpanded] = useState(false);
  const [paramsExpanded, setParamsExpanded] = useState(false);

  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);

  // Sync state to parent configuration
  function updateParentConfig(updates: Partial<NonNullable<WizardData['restConfig']>>) {
    onUpdate({
      restConfig: {
        url,
        method,
        body: method === 'POST' ? body : undefined,
        headers: listToRecord(headersList),
        params: listToRecord(paramsList),
        ...cfg,
        ...updates,
      },
    });
  }

  function handleMethodChange(newMethod: 'GET' | 'POST') {
    const nextHeaders = [...headersList];
    if (newMethod === 'POST') {
      const hasContentType = nextHeaders.some((h) => h.key.toLowerCase() === 'content-type');
      if (!hasContentType) {
        nextHeaders.push({
          id: Math.random().toString(),
          key: 'Content-Type',
          value: 'application/json',
        });
      }
    }
    setMethod(newMethod);
    setHeadersList(nextHeaders);
    updateParentConfig({
      method: newMethod,
      headers: listToRecord(nextHeaders),
    });
  }

  async function handleTestConnection() {
    if (!url.trim()) return;
    setPreviewing(true);
    setPreview(null);

    const headersRec = listToRecord(headersList);
    const paramsRec = listToRecord(paramsList);

    try {
      const res = await fetch('/api/reports/wizard/rest-fetch', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: url.trim(),
          method,
          headers: headersRec,
          params: paramsRec,
          body: method === 'POST' ? body : undefined,
        }),
      });

      const result = (await res.json()) as PreviewResult;
      setPreview(result);

      if (!result.error && result.rows.length > 0) {
        const cols = buildColumns(result.columns, result.rows);
        onUpdate({
          rawData: result.rows,
          columns: cols,
          restConfig: {
            url: url.trim(),
            method,
            body: method === 'POST' ? body : undefined,
            headers: headersRec,
            params: paramsRec,
          },
        });
      }
    } catch {
      setPreview({
        rows: [],
        totalRows: 0,
        columns: [],
        error: t('proxyConnectionError'),
        statusCode: 500,
      });
    } finally {
      setPreviewing(false);
    }
  }

  // Auto-update parent when URL or Body loses focus or changes
  const handleUrlBlur = () => updateParentConfig({ url: url.trim() });
  const handleBodyBlur = () => updateParentConfig({ body });

  const previewCols: WizardColumn[] =
    preview && !preview.error ? buildColumns(preview.columns, preview.rows) : data.columns ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('title')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">
          {t('subtitle')}{' '}
          <code className="text-xs bg-[var(--color-surface-raised)] px-1 py-0.5 rounded text-primary">
            {`{{params.mi_parametro}}`}
          </code>
        </p>
      </div>

      {/* URL & Method row */}
      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium text-[var(--color-fg)]">{t('endpointUrl')}</label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Dropdown
            value={method}
            options={[
              { label: 'GET', value: 'GET' },
              { label: 'POST', value: 'POST' },
            ]}
            onChange={(e) => handleMethodChange(e.value as 'GET' | 'POST')}
            className="w-28 text-xs"
            style={{ height: 36 }}
            pt={{
              input: {
                style: {
                  height: '100%',
                  padding: '0 10px',
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 13,
                },
              },
            }}
          />
          <InputText
            type="url"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              onUpdate({ restConfig: { ...cfg, url: e.target.value } });
            }}
            onBlur={handleUrlBlur}
            placeholder={t('urlPlaceholder')}
            className="flex-1"
            style={{ height: 36, fontSize: 13 }}
            required
          />
        </div>
      </div>

      {/* POST Body Textarea */}
      {method === 'POST' && (
        <div className="flex flex-col gap-1.5 p-3 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-md">
          <label className="text-xs font-semibold text-[var(--color-fg)]">{t('requestBody')}</label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onBlur={handleBodyBlur}
            rows={5}
            placeholder={t('bodyPlaceholder')}
            spellCheck={false}
            className="w-full rounded border border-[var(--color-border)] p-2 font-mono text-xs focus:border-primary focus:outline-none"
          />
        </div>
      )}

      {/* Collapsible Headers Section */}
      <div className="border border-[var(--color-border)] rounded-md overflow-hidden">
        <button
          type="button"
          onClick={() => setHeadersExpanded(!headersExpanded)}
          className="w-full flex justify-between items-center px-3 py-2 bg-[var(--color-surface-2)] text-xs font-semibold text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
        >
          <span>{t('optionalHeaders', { count: headersList.filter((h) => h.key.trim()).length })}</span>
          <i className={`pi pi-chevron-${headersExpanded ? 'up' : 'down'}`} style={{ fontSize: 10 }} />
        </button>
        {headersExpanded && (
          <div className="p-3 border-t border-[var(--color-border)] bg-[var(--color-surface)]">
            <KeyValEditor
              list={headersList}
              onChange={(newList) => {
                setHeadersList(newList);
                updateParentConfig({ headers: listToRecord(newList) });
              }}
              placeholderKey={t('headerNamePlaceholder')}
              placeholderVal={t('headerValuePlaceholder')}
              addButtonLabel={t('addHeader')}
            />
          </div>
        )}
      </div>

      {/* Collapsible Testing Parameters Section */}
      <div className="border border-[var(--color-border)] rounded-md overflow-hidden">
        <button
          type="button"
          onClick={() => setParamsExpanded(!paramsExpanded)}
          className="w-full flex justify-between items-center px-3 py-2 bg-[var(--color-surface-2)] text-xs font-semibold text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
        >
          <span>{t('testParams', { count: paramsList.filter((p) => p.key.trim()).length })}</span>
          <i className={`pi pi-chevron-${paramsExpanded ? 'up' : 'down'}`} style={{ fontSize: 10 }} />
        </button>
        {paramsExpanded && (
          <div className="p-3 border-t border-[var(--color-border)] bg-[var(--color-surface)]">
            <p className="text-[11px] text-[var(--color-faint)] mb-2">
              {t.rich('paramsHint', {
                code: () => (
                  <code className="text-[10px] bg-[var(--color-surface-2)] px-1 py-0.2 rounded font-mono">{`{{params.mi_variable}}`}</code>
                ),
              })}
            </p>
            <KeyValEditor
              list={paramsList}
              onChange={(newList) => {
                setParamsList(newList);
                updateParentConfig({ params: listToRecord(newList) });
              }}
              placeholderKey={t('paramNamePlaceholder')}
              placeholderVal={t('paramValuePlaceholder')}
              addButtonLabel={t('addParam')}
            />
          </div>
        )}
      </div>

      {/* Test and preview triggers */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Button
          id={WIZARD_PREVIEW_BTN_ID}
          label={previewing ? t('connecting') : t('testConnection')}
          icon={previewing ? 'pi pi-spin pi-spinner' : 'pi pi-play'}
          disabled={previewing || !url.trim()}
          onClick={() => void handleTestConnection()}
        />
        {preview && !preview.error && (
          <span style={{ fontSize: 12, color: 'var(--color-success, #16a34a)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <i className="pi pi-check-circle" />
            {t('recordsFound', { count: preview.totalRows })}
          </span>
        )}
      </div>

      {/* Error display */}
      {preview?.error && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--color-danger, #dc2626)', padding: '8px 12px', background: 'color-mix(in srgb, var(--color-danger) 14%, var(--color-surface, #fff))', borderRadius: 6 }}>
          <i className="pi pi-times-circle" />
          <span>
            {preview.statusCode ? t('httpStatusPrefix', { status: preview.statusCode }) : ''}
            {preview.error}
          </span>
        </div>
      )}

      {/* Preview results */}
      {preview && !preview.error && preview.rows.length > 0 && (
        <div>
          <p className="text-sm font-medium text-[var(--color-muted)] mb-2">{t('previewLabel')}</p>
          <DataPreview columns={previewCols} rows={preview.rows} maxRows={10} totalRows={preview.totalRows} />
        </div>
      )}

      {preview && !preview.error && preview.rows.length === 0 && (
        <div style={{ textAlign: 'center', padding: '16px 0', fontSize: 13, color: 'var(--color-faint, #9ca3af)', fontStyle: 'italic' }}>
          {t('emptyList')}
        </div>
      )}
    </div>
  );
}
