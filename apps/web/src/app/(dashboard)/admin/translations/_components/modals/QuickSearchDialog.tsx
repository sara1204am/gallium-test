'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { InputText } from 'primereact/inputtext';
import { listKeys, type ApiKey } from '@/lib/api/translations';
import { Icon, KeyPathDisplay } from '../ui';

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
      className="tm-root"
      style={{ width: 560, maxWidth: '95vw' }}
      modal
      dismissableMask
      aria-modal="true"
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 11,
          padding: '4px 2px 14px',
          borderBottom: '1px solid var(--tm-border)',
        }}
      >
        <Icon name="search" size={19} color="var(--tm-text-3)" />
        <InputText
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('placeholder')}
          aria-label={t('title')}
          style={{
            flex: 1,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            fontSize: 15.5,
            color: 'var(--tm-text)',
            fontFamily: 'var(--tm-font)',
            padding: 0,
          }}
        />
      </div>
      <div
        role="listbox"
        aria-live="polite"
        style={{
          marginTop: 8,
          maxHeight: 400,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        {loading && (
          <div
            role="status"
            style={{ fontSize: 13, color: 'var(--tm-text-3)', padding: '8px 12px' }}
          >
            {tAria('loading')}…
          </div>
        )}
        {!loading && items.length === 0 && (
          <div
            style={{
              fontSize: 13.5,
              color: 'var(--tm-text-3)',
              padding: '24px 12px',
              textAlign: 'center',
            }}
          >
            {t('empty')}
          </div>
        )}
        {items.map((k) => (
          <button
            type="button"
            key={k.id}
            onClick={() => {
              onSelect(k.id);
              onClose();
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'var(--tm-accent-light)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              width: '100%',
              padding: '10px 12px',
              border: 'none',
              background: 'transparent',
              borderRadius: 9,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'background 0.12s',
            }}
          >
            <Icon name="globe" size={16} color="var(--tm-text-3)" />
            <span
              style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}
            >
              <KeyPathDisplay keyPath={k.keyPath} />
            </span>
            <span style={{ color: 'var(--tm-text-3)', fontSize: 12, flexShrink: 0 }}>
              {k.namespace}
            </span>
          </button>
        ))}
      </div>
    </AppDialog>
  );
}
