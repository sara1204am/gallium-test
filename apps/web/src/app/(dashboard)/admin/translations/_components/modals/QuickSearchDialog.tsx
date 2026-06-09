'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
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
  const t = useTranslations('translationManager.modals.quickSearch');
  const tAria = useTranslations('translationManager.shell.aria');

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
    <AppDialog
      header={t('title')}
      visible={open}
      onHide={onClose}
      style={{ width: 560, maxWidth: '95vw' }}
      modal
      dismissableMask
      aria-modal="true"
    >
      <InputText
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('placeholder')}
        aria-label={t('title')}
        style={{ width: '100%' }}
      />
      <div
        role="listbox"
        aria-live="polite"
        style={{ marginTop: 12, maxHeight: 400, overflowY: 'auto' }}
      >
        {loading && (
          <div role="status" style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
            {tAria('loading')}…
          </div>
        )}
        {!loading && items.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>{t('empty')}</div>
        )}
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
    </AppDialog>
  );
}
