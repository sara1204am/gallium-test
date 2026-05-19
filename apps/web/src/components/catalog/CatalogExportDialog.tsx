'use client';

import { useState, useEffect } from 'react';
import { listCatalogs, type CatalogRow } from '@/lib/api/catalog';
import { exportCatalogs, type ExportParams } from '@/lib/api/catalog-export';

interface CatalogExportDialogProps {
  onClose: () => void;
  preselectedIds?: string[];
}

export function CatalogExportDialog({ onClose, preselectedIds }: CatalogExportDialogProps) {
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
    listCatalogs().then(setCatalogs).catch((e) => setError(e instanceof Error ? e.message : 'Failed to load catalogs'));
  }, []);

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
      setError(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setLoading(false);
    }
  };

  const modalOverlay: React.CSSProperties = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 1000,
  };

  const modalStyle: React.CSSProperties = {
    background: '#fff', borderRadius: 'var(--radius)', padding: 24,
    maxWidth: 560, width: '90%', maxHeight: '85vh', overflow: 'auto',
    boxShadow: '0 4px 24px rgba(0,0,0,0.15)',
  };

  return (
    <div style={modalOverlay} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={modalStyle}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Export Catalogs</h2>
          <div style={{ flex: 1 }} />
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--color-muted)' }}>✕</button>
        </div>

        {error && (
          <div style={{ color: '#dc2626', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', marginBottom: 16 }}>{error}</div>
        )}

        <div style={{ marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-muted)', marginBottom: 8 }}>Select catalogs:</p>
          <div style={{ maxHeight: 200, overflow: 'auto', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 4 }}>
            {catalogs.map((cat) => (
              <label key={cat.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 4, cursor: 'pointer', fontSize: 13 }}>
                <input type="checkbox" checked={selectedIds.has(cat.id)} onChange={() => toggleCatalog(cat.id)} />
                <code style={{ fontFamily: 'monospace', fontSize: 12 }}>{cat.code}</code>
                <span style={{ color: 'var(--color-muted)' }}>{cat.name}</span>
                <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>({cat._count.items} items)</span>
              </label>
            ))}
          </div>
          {catalogs.length > 0 && (
            <div style={{ fontSize: 12, marginTop: 4 }}>
              <button type="button" onClick={() => setSelectedIds(new Set(catalogs.map((c) => c.id)))} style={{ background: 'none', border: 'none', color: 'var(--color-primary)', cursor: 'pointer', fontSize: 12 }}>Select all</button>
              {' / '}
              <button type="button" onClick={() => setSelectedIds(new Set())} style={{ background: 'none', border: 'none', color: 'var(--color-muted)', cursor: 'pointer', fontSize: 12 }}>Clear</button>
            </div>
          )}
        </div>

        <div style={{ marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-muted)', marginBottom: 8 }}>Format:</p>
          <div style={{ display: 'flex', gap: 8 }}>
            {(['csv', 'xlsx', 'json'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                style={{
                  padding: '6px 14px', fontSize: 13, borderRadius: 'var(--radius)', cursor: 'pointer',
                  background: format === f ? 'var(--color-primary)' : 'transparent',
                  color: format === f ? 'var(--color-primary-fg, #fff)' : 'var(--color-fg)',
                  border: format === f ? '1px solid var(--color-primary)' : '1px solid var(--color-border)',
                  fontWeight: format === f ? 500 : 400,
                }}
              >{f.toUpperCase()}</button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-muted)', marginBottom: 8 }}>Options:</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={includeTranslations} onChange={(e) => setIncludeTranslations(e.target.checked)} />
              Include all translations (7 languages)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={includeHierarchy} onChange={(e) => setIncludeHierarchy(e.target.checked)} />
              Include hierarchy (parent code)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
              Include inactive items
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={includeMetadata} onChange={(e) => setIncludeMetadata(e.target.checked)} />
              Include metadata (ID, timestamps)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input type="checkbox" checked={combined} onChange={(e) => setCombined(e.target.checked)} />
              Single file (all catalogs combined)
            </label>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={{ background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
          <button type="button" onClick={handleExport} disabled={loading || selectedIds.size === 0} style={{ background: 'var(--color-primary)', color: '#fff', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>
            {loading ? 'Exporting…' : `Export (${selectedIds.size} catalog${selectedIds.size !== 1 ? 's' : ''})`}
          </button>
        </div>
      </div>
    </div>
  );
}
