'use client';
// [WIZ-EPIC] Single-datasource modal for the designer.
// Type + origin are shown readonly. prisma-query exposes WHERE + ORDER BY editors.
// The full ColumnManager (labels, types, visibility, calculated columns) + preview
// is shown below. DatasourceManager.tsx stays in place for future multi-DS support.

import React, { useState, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { InputTextarea } from 'primereact/inputtextarea';
import type { Datasource, ParameterDef } from '@ga10/shared';
import type { WizardColumn } from '../wizard/wizard.types';
import { ColumnManager } from '../wizard/shared/ColumnManager';
import { DataPreview } from '../wizard/shared/DataPreview';
import { WhereBuilder } from '../wizard/shared/WhereBuilder';
import { getCsrfToken } from '@/lib/api/client';

interface Props {
  visible: boolean;
  datasource: Datasource | null;
  onSave: (ds: Datasource) => void;
  onHide: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function deriveColumns(ds: Datasource): WizardColumn[] {
  if (ds.columns && ds.columns.length > 0) {
    return ds.columns as WizardColumn[];
  }
  const keys: string[] = ds.fields?.length
    ? ds.fields
    : Array.isArray(ds.sampleData) && ds.sampleData.length > 0
      ? Object.keys(ds.sampleData[0] as Record<string, unknown>)
      : [];
  return keys.map((key) => ({ key, label: key, type: 'text' as const, visible: true }));
}

type T = ReturnType<typeof useTranslations>;

function typeLabel(type: Datasource['type'], t: T): string {
  const MAP: Record<string, string> = {
    'prisma-query': t('modalTypeDatabase'),
    'internal':     t('modalTypeInternal'),
    'rest-api':     t('typeRestApi'),
    'graphql':      t('typeGraphql'),
    'static':       t('typeStatic'),
  };
  return MAP[type] ?? type;
}

function originLabel(ds: Datasource, t: T): string {
  switch (ds.type) {
    case 'prisma-query': return ds.model ?? '—';
    case 'internal':     return ds.queryKey ?? '—';
    case 'rest-api':
    case 'graphql':      return ds.url ?? '—';
    case 'static':       return t('typeStatic');
    default:             return '—';
  }
}

// ── Component ─────────────────────────────────────────────────────────────────

function DatasourceModalInner({ visible, datasource, onSave, onHide }: Props & { datasource: Datasource }) {
  const t = useTranslations('reports.dataBuilder');
  const [columns,    setColumns]    = useState<WizardColumn[]>(() => deriveColumns(datasource));
  const [where,      setWhere]      = useState<Record<string, unknown>>(() =>
    (datasource.where as Record<string, unknown>) ?? {},
  );
  const [whereParams, setWhereParams] = useState<ParameterDef[]>(() => datasource.params ?? []);
  const [orderByStr, setOrderByStr] = useState(() =>
    datasource.orderBy ? JSON.stringify(datasource.orderBy, null, 2) : '{}',
  );
  const [orderByError, setOrderByError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Available fields for the WHERE builder — model columns/fields (not calculated).
  const whereFields = useMemo(
    () => deriveColumns(datasource).filter((c) => !c.isCalculated).map((c) => c.key),
    [datasource],
  );

  const sampleRows = useMemo((): Record<string, unknown>[] =>
    Array.isArray(datasource.sampleData)
      ? (datasource.sampleData as Record<string, unknown>[])
      : [],
    [datasource.sampleData],
  );

  async function handleSave() {
    let orderBy = datasource.orderBy;

    if (datasource.type === 'prisma-query') {
      try { orderBy = JSON.parse(orderByStr) as Record<string, 'asc' | 'desc'>; setOrderByError(null); }
      catch { setOrderByError(t('invalidJson')); return; }
    }

    const updated: Datasource = {
      ...datasource,
      where: datasource.type === 'prisma-query' ? where : datasource.where,
      params: datasource.type === 'prisma-query' ? whereParams : datasource.params,
      orderBy,
      columns: columns as Datasource['columns'],
      fields: columns.filter((c) => !c.isCalculated && c.visible).map((c) => c.key),
    };

    // A prisma-query is the only type whose filters/ordering are edited here, so
    // re-run it on save to refresh the mock-preview sample rows. Skipped when it
    // declares params (no values to supply in this modal — the live preview
    // prompts for those) — the structural change still saves with the old rows.
    const canRefresh = datasource.type === 'prisma-query' && !!updated.model && whereParams.length === 0;
    if (canRefresh) {
      setSaving(true);
      setSaveError(null);
      try {
        const csrf = getCsrfToken();
        const res = await fetch('/api/reports/datasources/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
          credentials: 'include',
          body: JSON.stringify({
            type: 'prisma-query',
            model: updated.model,
            where: updated.where,
            select: updated.select,
            orderBy: updated.orderBy,
            params: {},
            paramDefs: updated.params ?? [],
          }),
        });
        const data = await res.json() as { rows?: unknown[]; error?: { code?: string } };
        if (!res.ok) throw new Error(data.error?.code ?? 'error');
        updated.sampleData = (data.rows ?? []) as Datasource['sampleData'];
      } catch (err) {
        // Keep the modal open so the user can fix the filters/ordering or cancel.
        setSaveError(err instanceof Error ? err.message : t('refreshError'));
        return;
      } finally {
        setSaving(false);
      }
    }

    onSave(updated);
  }

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <i className="pi pi-database" style={{ fontSize: 16, color: 'var(--color-primary, #2563eb)' }} />
      <span style={{ fontWeight: 700, fontSize: 15 }}>{t('dataSource')}</span>
    </div>
  );

  const footer = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
      {saveError && <span style={{ flex: 1, fontSize: 11, color: 'var(--color-danger, #dc2626)', textAlign: 'left' }}>{saveError}</span>}
      <Button label={t('cancel')} severity="secondary" outlined size="small" onClick={onHide} disabled={saving} />
      <Button
        label={saving ? t('saveAndRefresh') : t('saveChanges')}
        icon={saving ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
        size="small"
        onClick={() => void handleSave()}
        disabled={saving}
      />
    </div>
  );

  return (
    <Dialog
      visible={visible}
      onHide={onHide}
      header={header}
      footer={footer}
      style={{ width: 700, maxWidth: '95vw' }}
      modal
      draggable={false}
      resizable={false}
      pt={{ content: { style: { padding: '8px 20px 4px' } } }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>

        {/* Tipo + origen — readonly */}
        <div style={{
          display: 'flex', gap: 24, padding: '12px 16px',
          background: 'var(--color-surface-2, #f9fafb)', borderRadius: 8, border: '1px solid var(--color-border, #e5e7eb)',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-muted, #6b7280)', letterSpacing: '0.05em' }}>{t('typeUpper')}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-primary, #2563eb)', background: 'color-mix(in srgb, var(--color-primary) 14%, var(--color-surface, #fff))', padding: '2px 10px', borderRadius: 99, whiteSpace: 'nowrap' }}>
              {typeLabel(datasource.type, t)}
            </span>
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-muted, #6b7280)', letterSpacing: '0.05em' }}>{t('originUpper')}</span>
            <span style={{ fontSize: 13, color: 'var(--color-fg, #111827)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {originLabel(datasource, t)}
            </span>
          </div>
          {datasource.name && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-muted, #6b7280)', letterSpacing: '0.05em' }}>{t('nameUpper')}</span>
              <span style={{ fontSize: 13, color: 'var(--color-fg, #111827)', fontWeight: 500 }}>{datasource.name}</span>
            </div>
          )}
        </div>

        {/* prisma-query: WHERE (visual builder, value = fixed or parameter) + ORDER BY */}
        {datasource.type === 'prisma-query' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-fg, #111827)' }}>{t('filtersWhere')}</label>
              <WhereBuilder
                fields={whereFields}
                value={where}
                params={whereParams}
                onChange={(w, p) => { setWhere(w); setWhereParams(p); }}
              />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-fg, #111827)' }}>{t('orderingOrderBy')}</label>
              <InputTextarea
                value={orderByStr}
                onChange={(e) => { setOrderByStr(e.target.value); setOrderByError(null); }}
                rows={5}
                style={{ fontFamily: 'monospace', fontSize: 11, width: '100%', resize: 'vertical' }}
              />
              {orderByError && <span style={{ fontSize: 11, color: 'var(--color-danger, #dc2626)' }}>{orderByError}</span>}
            </div>
          </div>
        )}

        {/* Columnas */}
        <div>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-fg, #111827)', display: 'block', marginBottom: 8 }}>
            {t('columns')}
          </label>
          <ColumnManager
            columns={columns}
            onChange={setColumns}
            sampleData={sampleRows}
          />
        </div>

        {/* Vista previa */}
        {sampleRows.length > 0 && (
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-fg, #111827)', display: 'block', marginBottom: 8 }}>
              {t('preview')}
            </label>
            <DataPreview
              columns={columns}
              rows={sampleRows}
              maxRows={5}
              totalRows={sampleRows.length}
            />
          </div>
        )}
      </div>
    </Dialog>
  );
}

// Outer wrapper: remounts inner on datasource change; shows empty-state when null.
export function DatasourceModal({ datasource, visible, onHide, onSave }: Props) {
  const t = useTranslations('reports.dataBuilder');
  if (!datasource) {
    return (
      <Dialog
        visible={visible}
        onHide={onHide}
        header={<span style={{ fontWeight: 700 }}><i className="pi pi-database" style={{ marginRight: 8, color: 'var(--color-primary, #2563eb)' }} />{t('dataSource')}</span>}
        style={{ width: 480 }}
        modal
        draggable={false}
      >
        <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--color-faint, #9ca3af)' }}>
          <i className="pi pi-database" style={{ fontSize: 36, display: 'block', marginBottom: 12, color: 'var(--color-border, #e5e7eb)' }} />
          <p style={{ fontSize: 14, margin: 0 }}>{t('noDatasourceConfigured')}</p>
          <p style={{ fontSize: 12, marginTop: 6 }}>{t('createFromWizardHint')}</p>
        </div>
      </Dialog>
    );
  }
  return <DatasourceModalInner key={datasource.id} datasource={datasource} visible={visible} onHide={onHide} onSave={onSave} />;
}
