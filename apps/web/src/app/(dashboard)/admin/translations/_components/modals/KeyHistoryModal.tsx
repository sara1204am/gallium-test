'use client';

import { useEffect, useState } from 'react';
import { AppDialog } from '@/components/ui/AppDialog';
import { Icon } from '../ui';

interface HistoryEntry {
  id: string;
  date: string;
  changeType: string;
  previousValue: string | null;
  newValue: string | null;
  languageCode: string | null;
  changedBy: string;
}

export interface KeyHistoryModalProps {
  open: boolean;
  keyId: string | null;
  onClose: () => void;
}

export function KeyHistoryModal({ open, keyId, onClose }: KeyHistoryModalProps) {
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !keyId) return;
    setLoading(true);
    void fetch(`/api/translations/history?keyId=${keyId}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((res: { rows: HistoryEntry[] }) => setItems(res.rows ?? []))
      .finally(() => setLoading(false));
  }, [open, keyId]);

  return (
    <AppDialog header="Key history" visible={open} onHide={onClose} style={{ width: 580, maxWidth: '95vw' }} modal dismissableMask>
      {loading && <div style={{ color: 'var(--tm-text-3)', fontSize: 13 }}>Loading…</div>}
      {!loading && items.length === 0 && (
        <div style={{ color: 'var(--tm-text-3)', fontSize: 13 }}>No history yet.</div>
      )}
      {!loading &&
        items.map((h) => (
          <div
            key={h.id}
            style={{
              display: 'flex',
              gap: 10,
              padding: '10px 0',
              borderBottom: '1px solid var(--tm-border-light)',
            }}
          >
            <Icon name="clock" size={14} color="var(--tm-text-3)" />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>
                {new Date(h.date).toLocaleString()} · {h.changedBy} · {h.changeType}
                {h.languageCode && ` · ${h.languageCode}`}
              </div>
              {h.previousValue && (
                <div style={{ fontSize: 12, textDecoration: 'line-through', color: '#dc2626' }}>{h.previousValue}</div>
              )}
              {h.newValue && <div style={{ fontSize: 12, color: '#16a34a' }}>{h.newValue}</div>}
            </div>
          </div>
        ))}
    </AppDialog>
  );
}
