'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import { Checkbox } from 'primereact/checkbox';
import { SelectButton } from 'primereact/selectbutton';
import { Message } from 'primereact/message';
import { listCatalogs, type CatalogRow } from '@/lib/api/catalog';
import { exportCatalogs, type ExportParams } from '@/lib/api/catalog-export';

interface CatalogExportDialogProps {
  onClose: () => void;
  preselectedIds?: string[];
}

export function CatalogExportDialog({ onClose, preselectedIds }: CatalogExportDialogProps) {
  const t = useTranslations('dashboardPages');

  const [catalogs, setCatalogs] = useState<CatalogRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(preselectedIds ?? []));
  const [format, setFormat] = useState<ExportParams['format']>('xlsx');
  const [includeTranslations, setIncludeTranslations] = useState(true);
  const [includeHierarchy, setIncludeHierarchy] = useState(true);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [includeMetadata, setIncludeMetadata] = useState(false);
  const [combined, setCombined] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listCatalogs()
      .then(setCatalogs)
      .catch((e) => setError(e instanceof Error ? e.message : t('catalogs.workbench.exportLoadFailed')));
  }, [t]);

  const toggleCatalog = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExport = async () => {
    if (selectedIds.size === 0) return;
    setLoading(true);
    setError(null);
    try {
      await exportCatalogs({
        catalogIds: [...selectedIds],
        format,
        includeTranslations,
        includeHierarchy,
        includeInactive,
        includeMetadata,
        combined,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('catalogs.workbench.exportFailed'));
    } finally {
      setLoading(false);
    }
  };

  const formatOptions = [
    { label: 'CSV', value: 'csv' },
    { label: 'XLSX', value: 'xlsx' },
    { label: 'JSON', value: 'json' },
  ];

  const footer = (
    <div>
      <Button
        label={t('catalogs.workbench.cancel')}
        icon="pi pi-times"
        text
        disabled={loading}
        onClick={onClose}
      />
      <Button
        label={t('catalogs.workbench.exportBtnLabel', { count: selectedIds.size })}
        icon="pi pi-download"
        loading={loading}
        disabled={selectedIds.size === 0}
        onClick={() => void handleExport()}
      />
    </div>
  );

  return (
    <Dialog
      visible
      onHide={onClose}
      header={
        <span>
          <i className="pi pi-download" style={{ marginRight: 8 }} />
          {t('catalogs.workbench.exportTitle')}
        </span>
      }
      style={{ width: 540, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      {error && (
        <Message severity="error" text={error} style={{ width: '100%', marginBottom: 16 }} />
      )}

      {/* Catalog selection */}
      <div style={{ marginBottom: 18 }}>
        <label className="field-label" style={{ marginBottom: 6 }}>
          {t('catalogs.workbench.exportSelectCatalogs')}
        </label>
        <div style={{
          maxHeight: 240,
          overflowY: 'auto',
          border: '1px solid #e5e7eb',
          borderRadius: 8,
          padding: '4px 0',
        }}>
          {catalogs.map((cat) => (
            <label
              key={cat.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '7px 12px',
                cursor: loading ? 'not-allowed' : 'pointer',
                fontSize: 13,
              }}
            >
              <Checkbox
                inputId={`export-cat-${cat.id}`}
                checked={selectedIds.has(cat.id)}
                onChange={() => !loading && toggleCatalog(cat.id)}
                disabled={loading}
              />
              <code style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12, color: '#4b5563' }}>
                {cat.code}
              </code>
              <span style={{ flex: 1, color: '#374151' }}>{cat.name}</span>
              <span style={{ fontSize: 11, color: '#9ca3af' }}>({cat._count.items})</span>
            </label>
          ))}
        </div>
        {catalogs.length > 0 && (
          <div style={{ fontSize: 12, marginTop: 6, display: 'flex', gap: 6 }}>
            <Button
              label={t('catalogs.workbench.exportSelectAll')}
              link
              size="small"
              disabled={loading}
              onClick={() => setSelectedIds(new Set(catalogs.map((c) => c.id)))}
              style={{ padding: '0 2px', fontSize: 12 }}
            />
            <span style={{ color: '#d1d5db' }}>·</span>
            <Button
              label={t('catalogs.workbench.exportClear')}
              link
              size="small"
              severity="secondary"
              disabled={loading}
              onClick={() => setSelectedIds(new Set())}
              style={{ padding: '0 2px', fontSize: 12 }}
            />
          </div>
        )}
      </div>

      {/* Format */}
      <div style={{ marginBottom: 18 }}>
        <label className="field-label" style={{ marginBottom: 6 }}>
          {t('catalogs.workbench.exportFormat')}
        </label>
        <SelectButton
          value={format}
          options={formatOptions}
          onChange={(e) => { if (e.value && !loading) setFormat(e.value as ExportParams['format']); }}
          allowEmpty={false}
          disabled={loading}
        />
      </div>

      {/* Options */}
      <div>
        <label className="field-label" style={{ marginBottom: 8 }}>
          {t('catalogs.workbench.exportOptions')}
        </label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {([
            { key: 'includeTranslations', value: includeTranslations, set: setIncludeTranslations, label: t('catalogs.workbench.exportIncludeTranslations') },
            { key: 'includeHierarchy', value: includeHierarchy, set: setIncludeHierarchy, label: t('catalogs.workbench.exportIncludeHierarchy') },
            { key: 'includeInactive', value: includeInactive, set: setIncludeInactive, label: t('catalogs.workbench.exportIncludeInactive') },
            { key: 'includeMetadata', value: includeMetadata, set: setIncludeMetadata, label: t('catalogs.workbench.exportIncludeMetadata') },
            { key: 'combined', value: combined, set: setCombined, label: t('catalogs.workbench.exportCombined') },
          ] as const).map(({ key, value, set, label }) => (
            <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: loading ? 'not-allowed' : 'pointer' }}>
              <Checkbox
                inputId={`export-opt-${key}`}
                checked={value}
                onChange={(e) => !loading && set(!!e.checked)}
                disabled={loading}
              />
              {label}
            </label>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
