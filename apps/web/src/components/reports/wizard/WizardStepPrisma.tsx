// [WIZ-EPIC]
'use client';
import React, { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import { DataPreview } from './shared/DataPreview';
import { WhereBuilder } from './shared/WhereBuilder';
import { ParamControl } from '../subscription/controls/ParamControl';
import { WIZARD_PREVIEW_BTN_ID, type WizardColumn, type WizardData } from './wizard.types';
import type { ParameterDef } from '@ga10/shared';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ModelMeta {
  key: string;
  label: string;
  fields: string[];
}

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

export function WizardStepPrisma({ data, onUpdate }: Props) {
  const t = useTranslations('reports.wizard.prisma');
  const [models, setModels] = useState<ModelMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [rowModeAlert, setRowModeAlert] = useState<number | null>(null);

  const cfg = data.prismaConfig;
  const modelKey = cfg?.model ?? '';
  const rowMode  = cfg?.rowMode ?? 'multiple';
  const select   = cfg?.select ?? [];
  const where    = cfg?.where ?? {};
  const orderBy  = cfg?.orderBy ?? [];
  const take     = cfg?.take ?? 200;
  const params: ParameterDef[] = cfg?.params ?? [];
  // Test values for the declared params, used to run the preview (like the whitelist flow).
  const [testParams, setTestParams] = useState<Record<string, string>>({});

  // Load Prisma models
  useEffect(() => {
    void fetch('/api/reports/prisma-models', { credentials: 'include' })
      .then((r) => r.json() as Promise<{ models: ModelMeta[] }>)
      .then(({ models: m }) => { setModels(m); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  function updateCfg(patch: Partial<NonNullable<WizardData['prismaConfig']>>) {
    onUpdate({ prismaConfig: { model: modelKey, rowMode, select, where, orderBy, take, ...cfg, ...patch } });
  }

  const currentMeta = models.find(m => m.key === modelKey);

  async function handlePreview() {
    if (!modelKey) return;
    setPreviewing(true);
    setPreview(null);
    try {
      // transform order by to prisma format
      const prismaOrderBy = orderBy.map(o => ({ [o.field]: o.dir }));

      // Build the test-param map: explicit test value, else the param's default.
      const previewParams: Record<string, string> = {};
      for (const p of params) {
        const v = testParams[p.name] ?? (p.default != null ? String(p.default) : '');
        if (v !== '') previewParams[p.name] = v;
      }

      const res = await fetch('/api/reports/wizard/prisma-preview', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelKey,
          select,
          where,
          orderBy: prismaOrderBy.length > 0 ? prismaOrderBy : undefined,
          take,
          params: previewParams,
          paramDefs: params,
        }),
      });
      const data = await res.json() as PreviewResult;
      setPreview(data);
      if (!data.error && data.rows.length > 0) {
        const cols = buildColumns(data.columns, data.rows);
        onUpdate({ rawData: data.rows, columns: cols });
        if (rowMode === 'single' && data.rows.length > 1) {
          updateCfg({ rowMode: 'multiple' });
          setRowModeAlert(data.rows.length);
        }
      }
    } catch {
      setPreview({ rows: [], totalRows: 0, columns: [], error: t('connectionError') });
    } finally {
      setPreviewing(false);
    }
  }

  const modelOptions = models.map((m) => ({ label: `${m.label} (${m.key})`, value: m.key }));
  const previewCols: WizardColumn[] = preview && !preview.error
    ? buildColumns(preview.columns, preview.rows)
    : (data.columns ?? []);

  function toggleSelect(field: string) {
    if (select.includes(field)) {
      updateCfg({ select: select.filter(f => f !== field) });
    } else {
      updateCfg({ select: [...select, field] });
    }
  }

  function handleSelectAll() {
    if (!currentMeta) return;
    if (select.length === currentMeta.fields.length) {
      updateCfg({ select: [] });
    } else {
      updateCfg({ select: [...currentMeta.fields] });
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('title')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">{t('subtitle')}</p>
      </div>

      {/* Model selector */}
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-[var(--color-fg)]">{t('modelLabel')}</label>
        {loading ? (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--color-faint, #9ca3af)', fontSize: 13 }}>
            <i className="pi pi-spin pi-spinner" style={{ fontSize: 14 }} /> {t('loadingModels')}
          </div>
        ) : (
          <Dropdown
            value={modelKey || null}
            options={modelOptions}
            onChange={(e) => { 
              const m = models.find(x => x.key === e.value);
              updateCfg({ model: e.value as string, select: m ? [...m.fields] : [] }); 
              setPreview(null); 
            }}
            placeholder={t('selectModel')}
            className="w-full"
            filter
          />
        )}
      </div>

      {currentMeta && (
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
                    onChange={() => { updateCfg({ rowMode: mode }); setRowModeAlert(null); }}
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

          {/* Campos (Select) */}
          <div className="flex flex-col gap-2 p-3 bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-md">
            <div className="flex justify-between items-center">
              <label className="text-sm font-medium text-[var(--color-fg)]">{t('selectedFields')}</label>
              <button type="button" onClick={handleSelectAll} className="text-xs text-primary hover:underline">
                {select.length === currentMeta.fields.length ? t('deselectAll') : t('selectAll')}
              </button>
            </div>
            <div className="flex flex-wrap gap-3 mt-1">
              {currentMeta.fields.map(f => (
                <div key={f} className="flex items-center gap-2 bg-[var(--color-surface)] px-2 py-1 border border-[var(--color-border)] rounded shadow-sm">
                  <Checkbox inputId={`sel-${f}`} checked={select.includes(f)} onChange={() => toggleSelect(f)} />
                  <label htmlFor={`sel-${f}`} className="text-xs cursor-pointer select-none">{f}</label>
                </div>
              ))}
            </div>
          </div>

          {/* Where Builder */}
          <div className="flex flex-col gap-2 p-3 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-md">
            <label className="text-sm font-medium text-[var(--color-fg)]">{t('filters')}</label>
            <WhereBuilder
              fields={currentMeta.fields}
              value={where}
              params={params}
              onChange={(w, p) => updateCfg({ where: w, params: p })}
            />
          </div>

          {/* Test values for declared parameters (used to run the preview) */}
          {params.length > 0 && (
            <div className="flex flex-col gap-2 p-3 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-md">
              <label className="text-sm font-medium text-[var(--color-fg)]">{t('paramTestValues')}</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {params.map((p) => (
                  <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label style={{ fontSize: 12, minWidth: 120, color: 'var(--color-fg, #111827)' }}>
                      {p.label ?? p.name}
                      {p.required && <span style={{ color: 'var(--color-danger, #dc2626)' }}> *</span>}
                    </label>
                    <div style={{ flex: 1 }}>
                      <ParamControl
                        param={p}
                        value={testParams[p.name] ?? ''}
                        onChange={(v) => setTestParams((prev) => ({ ...prev, [p.name]: v }))}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Order By + TAKE — sólo para múltiples registros */}
          {rowMode === 'multiple' && (
            <div className="flex flex-col gap-2 p-3 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-md">
              <label className="text-sm font-medium text-[var(--color-fg)]">{t('ordering')}</label>
              <div className="flex flex-col gap-2">
                {orderBy.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Dropdown
                      value={o.field}
                      options={currentMeta.fields.map(f => ({ label: f, value: f }))}
                      onChange={(e) => {
                        const n = [...orderBy];
                        n[i]!.field = e.value;
                        updateCfg({ orderBy: n });
                      }}
                      className="w-40 text-xs" style={{ height: 32 }}
                      pt={{ input: { style: { height: '100%', padding: '0 8px', display: 'flex', alignItems: 'center', fontSize: 12 } } }}
                    />
                    <Dropdown
                      value={o.dir}
                      options={[{ label: t('ascending'), value: 'asc' }, { label: t('descending'), value: 'desc' }]}
                      onChange={(e) => {
                        const n = [...orderBy];
                        n[i]!.dir = e.value;
                        updateCfg({ orderBy: n });
                      }}
                      className="w-32 text-xs" style={{ height: 32 }}
                      pt={{ input: { style: { height: '100%', padding: '0 8px', display: 'flex', alignItems: 'center', fontSize: 12 } } }}
                    />
                    <button
                      type="button"
                      onClick={() => updateCfg({ orderBy: orderBy.filter((_, idx) => idx !== i) })}
                      style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger, #dc2626)', padding: '0 4px', display: 'flex', alignItems: 'center' }}
                    >
                      <i className="pi pi-times" style={{ fontSize: 12 }} />
                    </button>
                  </div>
                ))}
                {orderBy.length < 3 && (
                  <Button
                    label={t('addCriterion')}
                    text size="small"
                    style={{ fontSize: 12, alignSelf: 'flex-start', padding: '4px 8px' }}
                    onClick={() => updateCfg({ orderBy: [...orderBy, { field: currentMeta.fields[0] || 'id', dir: 'asc' }] })}
                  />
                )}
              </div>

              <div className="mt-3 flex items-center gap-2 border-t pt-3">
                <label className="text-xs font-medium text-[var(--color-fg)]">{t('rowLimit')}</label>
                <InputText
                  type="number"
                  value={take.toString()}
                  onChange={(e) => updateCfg({ take: Math.max(1, Math.min(1000, Number(e.target.value) || 200)) })}
                  className="w-20 text-xs h-8 px-2"
                />
                <span className="text-xs text-[var(--color-faint)]">{t('max1000')}</span>
              </div>
            </div>
          )}

          {/* Preview button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Button
              id={WIZARD_PREVIEW_BTN_ID}
              label={previewing ? t('running') : t('viewData')}
              icon={previewing ? 'pi pi-spin pi-spinner' : 'pi pi-play'}
              disabled={previewing || select.length === 0}
              onClick={() => void handlePreview()}
            />
            {preview && !preview.error && (
              <span style={{ fontSize: 12, color: 'var(--color-success, #16a34a)' }}>
                <i className="pi pi-check-circle" style={{ marginRight: 4 }} />
                {t('recordsFound', { count: preview.totalRows })}
              </span>
            )}
          </div>

          {/* Alerta: se encontraron varios registros en modo único */}
          {rowModeAlert !== null && (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 14px', background: 'color-mix(in srgb, var(--color-warning) 14%, var(--color-surface, #fff))', border: '1px solid #fcd34d', borderRadius: 8, fontSize: 13 }}>
              <i className="pi pi-exclamation-triangle" style={{ color: 'var(--color-warning, #f59e0b)', fontSize: 16, marginTop: 1, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontWeight: 600, color: '#92400e' }}>{t('rowModeAlertTitle')}</span>
                <span style={{ color: '#78350f' }}> {t('rowModeAlertBody', { count: rowModeAlert })}</span>
              </div>
              <button
                type="button"
                onClick={() => setRowModeAlert(null)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-warning, #f59e0b)', padding: 2, flexShrink: 0 }}
              >
                <i className="pi pi-times" style={{ fontSize: 12 }} />
              </button>
            </div>
          )}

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
