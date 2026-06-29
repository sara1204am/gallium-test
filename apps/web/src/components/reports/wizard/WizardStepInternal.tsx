'use client';
// [WIZ-EPIC]
import React, { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { DataPreview } from './shared/DataPreview';
import { WIZARD_PREVIEW_BTN_ID, type WizardColumn, type WizardData } from './wizard.types';

// ── Types ─────────────────────────────────────────────────────────────────────

interface QueryMeta { key: string; fields: string[] }

interface PreviewResult {
  rows: Record<string, unknown>[];
  totalRows: number;
  columns: string[];
  error?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function inferType(values: unknown[]): WizardColumn['type'] {
  const sample = values.filter((v) => v !== null && v !== undefined && v !== '').slice(0, 10);
  if (sample.length === 0) return 'text';
  const dateRe = /^\d{4}-\d{2}-\d{2}T|^\d{4}-\d{2}-\d{2}$/;
  if (sample.every((v) => dateRe.test(String(v)))) return 'date';
  if (sample.every((v) => !Number.isNaN(Number(v)))) return 'number';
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

// ── Params editor ─────────────────────────────────────────────────────────────

function ParamEditor({
  params,
  onChange,
}: {
  params: Record<string, string>;
  onChange: (p: Record<string, string>) => void;
}) {
  const t = useTranslations('reports.wizard.internal');
  const entries = Object.entries(params);
  const rows = entries.length > 0 ? entries : [['', ''] as [string, string]];

  function set(oldKey: string, newKey: string, val: string) {
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) {
      if (k === oldKey) { if (newKey) next[newKey] = val; }
      else next[k] = v;
    }
    if (!oldKey && newKey) next[newKey] = val;
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-[var(--color-faint)] italic">
        {t('paramDefaultHint')}
      </p>
      <div className="flex flex-col gap-1.5">
        {rows.map(([k, v], i) => (
          <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <InputText
              value={k}
              onChange={(e) => set(k, e.target.value, v)}
              placeholder={t('paramNamePlaceholder')}
              style={{ flex: 1, height: 30, fontSize: 12, padding: '0 8px' }}
            />
            <InputText
              value={v}
              onChange={(e) => set(k, k, e.target.value)}
              placeholder={t('paramValuePlaceholder')}
              style={{ flex: 1, height: 30, fontSize: 12, padding: '0 8px' }}
            />
            {k && (
              <button
                type="button"
                onClick={() => { const n = { ...params }; delete n[k]; onChange(n); }}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger, #dc2626)', padding: '0 2px' }}
              >
                <i className="pi pi-times" style={{ fontSize: 11 }} />
              </button>
            )}
          </div>
        ))}
      </div>
      {entries.length > 0 && (
        <Button
          label={t('addParam')}
          text size="small"
          style={{ fontSize: 12, alignSelf: 'flex-start' }}
          onClick={() => onChange({ ...params, '': '' })}
        />
      )}
      {entries.length === 0 && (
        <Button
          label={t('addParam')}
          text size="small"
          style={{ fontSize: 12, alignSelf: 'flex-start' }}
          onClick={() => onChange({ '': '' })}
        />
      )}
    </div>
  );
}

// ── Single-row display ────────────────────────────────────────────────────────

function SingleRowDisplay({ row, columns }: { row: Record<string, unknown>; columns: WizardColumn[] }) {
  return (
    <div style={{ border: '1px solid var(--color-border, #e5e7eb)', borderRadius: 8, overflow: 'hidden' }}>
      {columns.filter((c) => c.visible).map((col, i) => (
        <div
          key={col.key}
          style={{
            display: 'flex',
            padding: '8px 12px',
            background: i % 2 === 0 ? 'var(--color-surface, #fff)' : 'var(--color-surface-2, #f9fafb)',
            borderBottom: i < columns.length - 1 ? '1px solid var(--color-surface-raised, #f3f4f6)' : 'none',
            fontSize: 13,
          }}
        >
          <span style={{ flex: '0 0 160px', fontWeight: 600, color: 'var(--color-fg, #111827)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {col.label}
          </span>
          <span style={{ flex: 1, color: 'var(--color-muted, #6b7280)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {String(row[col.key] ?? '—')}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface Props {
  data: WizardData;
  onUpdate: (patch: Partial<WizardData>) => void;
}

export function WizardStepInternal({ data, onUpdate }: Props) {
  const t = useTranslations('reports.wizard.internal');
  const [queries, setQueries] = useState<QueryMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);

  const cfg = data.internalConfig;
  const queryKey = cfg?.queryKey ?? '';
  const rowMode  = cfg?.rowMode ?? 'multiple';
  const params   = cfg?.params ?? {};

  // Load whitelisted queries
  useEffect(() => {
    void fetch('/api/reports/queries', { credentials: 'include' })
      .then((r) => r.json() as Promise<{ queries: QueryMeta[] }>)
      .then(({ queries: q }) => { setQueries(q); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  function updateCfg(patch: Partial<NonNullable<WizardData['internalConfig']>>) {
    onUpdate({ internalConfig: { queryKey, rowMode, params, ...cfg, ...patch } });
  }

  async function handlePreview() {
    if (!queryKey) return;
    setPreviewing(true);
    setPreview(null);
    try {
      const res = await fetch('/api/reports/wizard/query-preview', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ queryKey, params }),
      });
      const data = await res.json() as PreviewResult;
      setPreview(data);
      if (!data.error && data.rows.length > 0) {
        const cols = buildColumns(data.columns, data.rows);
        onUpdate({ rawData: data.rows, columns: cols, internalConfig: { queryKey, rowMode, params } });
      }
    } catch {
      setPreview({ rows: [], totalRows: 0, columns: [], error: t('connectionError') });
    } finally {
      setPreviewing(false);
    }
  }

  const queryOptions = queries.map((q) => ({ label: q.key, value: q.key }));
  const previewCols: WizardColumn[] = preview && !preview.error
    ? buildColumns(preview.columns, preview.rows)
    : (data.columns ?? []);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('title')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">{t('subtitle')}</p>
      </div>

      {/* Query selector */}
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-[var(--color-fg)]">{t('queryLabel')}</label>
        {loading ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--color-faint, #9ca3af)', fontSize: 13 }}>
            <i className="pi pi-spin pi-spinner" style={{ fontSize: 14 }} /> {t('loadingQueries')}
          </div>
        ) : (
          <Dropdown
            value={queryKey || null}
            options={queryOptions}
            onChange={(e) => { 
              const newKey = e.value as string;
              let defaultParams = params;
              if (newKey === 'beneficiary-list') {
                defaultParams = { officeId: '', status: '' };
              } else if (newKey === 'beneficiary-detail') {
                defaultParams = { id: 'seed-beneficiary-00-00000000000000' };
              }
              updateCfg({ queryKey: newKey, params: defaultParams }); 
              setPreview(null); 
            }}
            placeholder={t('selectQuery')}
            className="w-full"
            filter
          />
        )}
      </div>

      {queryKey && (
        <>
          {/* Row mode radio */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-[var(--color-fg)]">{t('resultType')}</label>
            <div style={{ display: 'flex', gap: 12 }}>
              {(['multiple', 'single'] as const).map((mode) => (
                <label
                  key={mode}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 16px',
                    border: `1.5px solid ${rowMode === mode ? 'var(--color-primary, #2563eb)' : 'var(--color-border, #e5e7eb)'}`,
                    borderRadius: 8,
                    cursor: 'pointer',
                    background: rowMode === mode ? 'color-mix(in srgb, var(--color-primary) 14%, var(--color-surface, #fff))' : 'var(--color-surface, #fff)',
                    transition: 'all 0.15s',
                    flex: 1,
                  }}
                >
                  <input
                    type="radio"
                    name="rowMode"
                    value={mode}
                    checked={rowMode === mode}
                    onChange={() => updateCfg({ rowMode: mode })}
                    style={{ accentColor: 'var(--color-primary, #2563eb)' }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13, color: rowMode === mode ? 'var(--color-primary, #2563eb)' : 'var(--color-fg, #111827)' }}>
                      {mode === 'multiple' ? t('multipleRecords') : t('singleRecord')}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--color-faint, #9ca3af)', marginTop: 2 }}>
                      {mode === 'multiple' ? t('multipleRecordsDesc') : t('singleRecordDesc')}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Params */}
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-[var(--color-fg)]">{t('testParams')}</label>
            <ParamEditor params={params} onChange={(p) => updateCfg({ params: p })} />
          </div>

          {/* Preview button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Button
              id={WIZARD_PREVIEW_BTN_ID}
              label={previewing ? t('running') : t('viewData')}
              icon={previewing ? 'pi pi-spin pi-spinner' : 'pi pi-play'}
              disabled={previewing}
              onClick={() => void handlePreview()}
            />
            {preview && !preview.error && (
              <span style={{ fontSize: 12, color: 'var(--color-success, #16a34a)' }}>
                <i className="pi pi-check-circle" style={{ marginRight: 4 }} />
                {t('recordsFound', { count: preview.totalRows })}
              </span>
            )}
          </div>

          {/* Error */}
          {preview?.error && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--color-danger, #dc2626)', padding: '8px 12px', background: 'color-mix(in srgb, var(--color-danger) 14%, var(--color-surface, #fff))', borderRadius: 6 }}>
              <i className="pi pi-times-circle" />
              <span>{typeof preview.error === 'string' ? preview.error : (preview.error as { code?: string }).code || JSON.stringify(preview.error)}</span>
            </div>
          )}

          {/* Preview results */}
          {preview && !preview.error && preview.rows.length > 0 && (
            <div>
              <p className="text-sm font-medium text-[var(--color-muted)] mb-2">{t('previewLabel')}</p>
              {rowMode === 'single' ? (
                <SingleRowDisplay row={preview.rows[0]!} columns={previewCols} />
              ) : (
                <DataPreview columns={previewCols} rows={preview.rows} maxRows={10} totalRows={preview.totalRows} />
              )}
            </div>
          )}

          {preview && !preview.error && preview.rows.length === 0 && (
            <div style={{ textAlign: 'center', padding: '16px 0', fontSize: 13, color: 'var(--color-faint, #9ca3af)', fontStyle: 'italic' }}>
              {t('noRecordsForParams')}
            </div>
          )}
        </>
      )}
    </div>
  );
}
