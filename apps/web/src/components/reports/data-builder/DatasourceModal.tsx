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
import type { Datasource } from '@ga10/shared';
import type { WizardColumn } from '../wizard/wizard.types';
import { ColumnManager } from '../wizard/shared/ColumnManager';
import { DataPreview } from '../wizard/shared/DataPreview';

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
  const [whereStr,   setWhereStr]   = useState(() =>
    datasource.where ? JSON.stringify(datasource.where, null, 2) : '{}',
  );
  const [orderByStr, setOrderByStr] = useState(() =>
    datasource.orderBy ? JSON.stringify(datasource.orderBy, null, 2) : '{}',
  );
  const [whereError,   setWhereError]   = useState<string | null>(null);
  const [orderByError, setOrderByError] = useState<string | null>(null);

  const sampleRows = useMemo((): Record<string, unknown>[] =>
    Array.isArray(datasource.sampleData)
      ? (datasource.sampleData as Record<string, unknown>[])
      : [],
    [datasource.sampleData],
  );

  function handleSave() {
    let where = datasource.where;
    let orderBy = datasource.orderBy;

    if (datasource.type === 'prisma-query') {
      try { where = JSON.parse(whereStr) as Record<string, unknown>; setWhereError(null); }
      catch { setWhereError(t('invalidJson')); return; }
      try { orderBy = JSON.parse(orderByStr) as Record<string, 'asc' | 'desc'>; setOrderByError(null); }
      catch { setOrderByError(t('invalidJson')); return; }
    }

    onSave({
      ...datasource,
      where,
      orderBy,
      columns: columns as Datasource['columns'],
      fields: columns.filter((c) => !c.isCalculated && c.visible).map((c) => c.key),
    });
  }

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <i className="pi pi-database" style={{ fontSize: 16, color: '#4f46e5' }} />
      <span style={{ fontWeight: 700, fontSize: 15 }}>{t('dataSource')}</span>
    </div>
  );

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
      <Button label={t('cancel')} severity="secondary" outlined size="small" onClick={onHide} />
      <Button label={t('saveChanges')} icon="pi pi-check" size="small" onClick={handleSave} />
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
          background: '#f9fafb', borderRadius: 8, border: '1px solid #e5e7eb',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', letterSpacing: '0.05em' }}>{t('typeUpper')}</span>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#4f46e5', background: '#ede9fe', padding: '2px 10px', borderRadius: 99, whiteSpace: 'nowrap' }}>
              {typeLabel(datasource.type, t)}
            </span>
          </div>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', letterSpacing: '0.05em' }}>{t('originUpper')}</span>
            <span style={{ fontSize: 13, color: '#374151', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {originLabel(datasource, t)}
            </span>
          </div>
          {datasource.name && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', letterSpacing: '0.05em' }}>{t('nameUpper')}</span>
              <span style={{ fontSize: 13, color: '#374151', fontWeight: 500 }}>{datasource.name}</span>
            </div>
          )}
        </div>

        {/* prisma-query: WHERE + ORDER BY */}
        {datasource.type === 'prisma-query' && (
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>{t('filtersWhere')}</label>
              <InputTextarea
                value={whereStr}
                onChange={(e) => { setWhereStr(e.target.value); setWhereError(null); }}
                rows={5}
                style={{ fontFamily: 'monospace', fontSize: 11, width: '100%', resize: 'vertical' }}
              />
              {whereError && <span style={{ fontSize: 11, color: '#dc2626' }}>{whereError}</span>}
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>{t('orderingOrderBy')}</label>
              <InputTextarea
                value={orderByStr}
                onChange={(e) => { setOrderByStr(e.target.value); setOrderByError(null); }}
                rows={5}
                style={{ fontFamily: 'monospace', fontSize: 11, width: '100%', resize: 'vertical' }}
              />
              {orderByError && <span style={{ fontSize: 11, color: '#dc2626' }}>{orderByError}</span>}
            </div>
          </div>
        )}

        {/* Columnas */}
        <div>
          <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 8 }}>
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
            <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 8 }}>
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
        header={<span style={{ fontWeight: 700 }}><i className="pi pi-database" style={{ marginRight: 8, color: '#4f46e5' }} />{t('dataSource')}</span>}
        style={{ width: 480 }}
        modal
        draggable={false}
      >
        <div style={{ padding: '32px 0', textAlign: 'center', color: '#9ca3af' }}>
          <i className="pi pi-database" style={{ fontSize: 36, display: 'block', marginBottom: 12, color: '#d1d5db' }} />
          <p style={{ fontSize: 14, margin: 0 }}>{t('noDatasourceConfigured')}</p>
          <p style={{ fontSize: 12, marginTop: 6 }}>{t('createFromWizardHint')}</p>
        </div>
      </Dialog>
    );
  }
  return <DatasourceModalInner key={datasource.id} datasource={datasource} visible={visible} onHide={onHide} onSave={onSave} />;
}
