'use client';

import { useEffect, useState } from 'react';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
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

export function KeyHistoryList({ keyId }: { keyId: string | null }) {
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const toastRef = useTranslationsToast();

  useEffect(() => {
    if (!keyId) {
      setItems([]);
      return;
    }
    setLoading(true);
    void fetch(`/api/translations/history?keyId=${keyId}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((res: { rows: HistoryEntry[] }) => setItems(res.rows ?? []))
      .finally(() => setLoading(false));
  }, [keyId]);

  const onRevert = async (id: string) => {
    try {
      const csrf = document.cookie.split(';').find((c) => c.trim().startsWith('ga10_csrf='))?.split('=')[1];
      const res = await fetch(`/api/translations/history/${id}/revert`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'x-csrf-token': csrf ?? '' },
      });
      if (!res.ok) throw new Error('Revert failed');
      toastRef.current?.show({ severity: 'success', summary: 'Reverted', detail: 'Value restored as DRAFT.', life: 3000 });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Revert failed',
        detail: e instanceof Error ? e.message : 'Unknown error',
        life: 4000,
      });
    }
  };

  if (loading) return <div style={{ color: 'var(--tm-text-3)', fontSize: 13 }}>Loading…</div>;
  if (items.length === 0) return <div style={{ color: 'var(--tm-text-3)', fontSize: 13 }}>No history yet.</div>;

  return (
    <div>
      {items.map((h) => (
        <div
          key={h.id}
          style={{
            display: 'flex',
            gap: 12,
            paddingBottom: 14,
            marginBottom: 14,
            borderBottom: '1px solid var(--tm-border-light)',
          }}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: h.changeType === 'AI_GENERATED' ? 'var(--tm-ai-light)' : 'var(--tm-accent-light)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {h.changeType === 'AI_GENERATED' ? (
              <Icon name="sparkles" size={13} color="var(--tm-ai)" />
            ) : (
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--tm-accent)' }}>U</span>
            )}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--tm-text-2)' }}>{h.changedBy}</span>
              <span style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>{new Date(h.date).toLocaleString()}</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: 'var(--tm-text-3)',
                  background: 'var(--tm-border)',
                  padding: '1px 5px',
                  borderRadius: 3,
                }}
              >
                {h.changeType}
              </span>
            </div>
            {h.languageCode && (
              <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginBottom: 3 }}>{h.languageCode}</div>
            )}
            {h.previousValue && (
              <div style={{ fontSize: 12, color: '#dc2626', textDecoration: 'line-through', marginBottom: 2 }}>
                {h.previousValue}
              </div>
            )}
            {h.newValue && (
              <div style={{ fontSize: 12, color: '#16a34a', fontWeight: 500 }}>{h.newValue}</div>
            )}
            {h.changeType !== 'AI_GENERATED' && h.changeType !== 'DELETE' && (
              <button
                type="button"
                onClick={() => void onRevert(h.id)}
                style={{
                  marginTop: 6,
                  fontSize: 11,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  color: 'var(--tm-accent)',
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  fontFamily: 'var(--tm-font)',
                }}
              >
                <Icon name="undo" size={11} color="currentColor" /> Revert to this
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
