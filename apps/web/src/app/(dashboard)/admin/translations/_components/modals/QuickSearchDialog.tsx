'use client';

import { useEffect, useState } from 'react';
import { Dialog } from 'primereact/dialog';
import { InputText } from 'primereact/inputtext';
import { listKeys, type ApiKey } from '@/lib/api/translations';
import { KeyPathDisplay } from '../ui';

export interface QuickSearchDialogProps {
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
}

export function QuickSearchDialog({ open, onClose, onSelect }: QuickSearchDialogProps) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setQ('');
      setItems([]);
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      setLoading(true);
      void listKeys({ search: q || undefined, pageSize: 20 })
        .then((res) => setItems(res.keys))
        .finally(() => setLoading(false));
    }, 200);
    return () => clearTimeout(t);
  }, [q, open]);

  return (
    <Dialog
      header="Quick search"
      visible={open}
      onHide={onClose}
      style={{ width: 560, maxWidth: '95vw' }}
      modal
      dismissableMask
    >
      <InputText
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search keys… (Cmd+K)"
        style={{ width: '100%' }}
      />
      <div style={{ marginTop: 12, maxHeight: 400, overflowY: 'auto' }}>
        {loading && <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>Loading…</div>}
        {!loading && items.length === 0 && <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>No matches.</div>}
        {items.map((k) => (
          <button
            type="button"
            key={k.id}
            onClick={() => {
              onSelect(k.id);
              onClose();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              width: '100%',
              padding: '8px 10px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              borderBottom: '1px solid var(--tm-border-light)',
              textAlign: 'left',
            }}
          >
            <KeyPathDisplay keyPath={k.keyPath} />
            <span style={{ color: 'var(--tm-text-3)', fontSize: 12, marginLeft: 'auto' }}>{k.namespace}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
