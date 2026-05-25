'use client';

import { useState } from 'react';
import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import type { CatalogRow } from './types';

interface DependenciesDialogProps {
  open: boolean;
  catalog: CatalogRow;
  allCatalogs: CatalogRow[];
  onClose: () => void;
  onAdd: (parentId: string) => Promise<void>;
  onRemove: (parentId: string) => Promise<void>;
}

export function DependenciesDialog(props: DependenciesDialogProps): ReactElement {
  const { open, catalog, allCatalogs, onClose, onAdd, onRemove } = props;
  const t = useTranslations('dashboardPages');

  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const currentParentIds = new Set(catalog.dependsOn.map((d) => d.parent.id));
  const available = allCatalogs.filter((c) => c.id !== catalog.id && !currentParentIds.has(c.id));

  async function add() {
    if (!selected) return;
    setBusy(true);
    try {
      await onAdd(selected);
      setSelected(null);
    } finally {
      setBusy(false);
    }
  }

  async function remove(parentId: string) {
    setBusy(true);
    try {
      await onRemove(parentId);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      visible={open}
      onHide={onClose}
      header={
        <span>
          <i className="pi pi-sitemap" style={{ marginRight: 8 }} />
          {t('catalogs.workbench.dependencies')}
        </span>
      }
      style={{ width: 520, maxWidth: '95vw' }}
      modal
      draggable={false}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            label={t('catalogs.workbench.cancel')}
            icon="pi pi-times"
            text
            onClick={onClose}
          />
        </div>
      }
    >
      {catalog.dependsOn.length === 0 ? (
        <p className="dim" style={{ fontSize: 13, margin: '4px 0 12px' }}>—</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: '0 0 12px', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {catalog.dependsOn.map((d) => (
            <li
              key={d.parent.id}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: '#fafbfd', border: '1px solid #e5e7eb', borderRadius: 8 }}
            >
              <span className="cell-value">{d.parent.code}</span>
              <span style={{ flex: 1, fontSize: 13, color: '#6b7280' }}>{d.parent.name ?? ''}</span>
              <Button
                icon="pi pi-trash"
                rounded
                text
                size="small"
                severity="danger"
                disabled={busy}
                onClick={() => void remove(d.parent.id)}
              />
            </li>
          ))}
        </ul>
      )}

      {available.length > 0 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Dropdown
            value={selected}
            options={available.map((c) => ({ label: c.name ? `${c.code} — ${c.name}` : c.code, value: c.id }))}
            onChange={(e) => setSelected((e.value as string | null) ?? null)}
            filter
            placeholder="…"
            style={{ flex: 1 }}
          />
          <Button
            label={t('catalogs.workbench.manage')}
            icon="pi pi-plus"
            size="small"
            disabled={!selected || busy}
            onClick={() => void add()}
          />
        </div>
      )}
    </Dialog>
  );
}
