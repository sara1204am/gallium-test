'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { syncEngine } from '@/lib/sync/sync-engine';

interface ServerConflict {
  id: string;
  opId: string;
  entityType: string;
  entityId: string;
  field: string;
  baseValue: unknown;
  currentValue: unknown;
  proposedValue: unknown;
  detectedAt: string;
  resolvedAt: string | null;
}

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(v.join('='));
  }
  return '';
}

function format(v: unknown): string {
  if (v === null || v === undefined) return '∅';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}

export function ConflictsClient() {
  const t = useTranslations('dashboardPages');
  const [items, setItems] = useState<ServerConflict[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const res = await fetch('/api/sync/conflicts', { credentials: 'include' });
    if (!res.ok) {
      setError(t('sync.loadError'));
      return;
    }
    const body = (await res.json()) as { items: ServerConflict[] };
    setItems(body.items);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function resolve(
    conflict: ServerConflict,
    resolution: 'kept_current' | 'accepted_proposed',
  ) {
    setBusyId(conflict.id);
    setError(null);
    try {
      const res = await fetch(`/api/sync/conflicts/${conflict.id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
        body: JSON.stringify({ resolution, value: conflict.proposedValue }),
      });
      if (!res.ok) {
        setError(t('sync.resolveError'));
        return;
      }
      // For `accepted_proposed`, enqueue a follow-up op that writes the user's
      // pick. We have to look up the current server version first (in real
      // use, the snapshot is already in Dexie; here we just refetch).
      if (resolution === 'accepted_proposed') {
        try {
          await syncEngine.queueOp({
            entityType: 'beneficiary',
            entityId: conflict.entityId,
            kind: 'update',
            fields: { [conflict.field]: conflict.proposedValue },
            baseVersion: null, // server will re-merge or accept based on current
          });
        } catch {
          // Best-effort follow-up. The user can also retry from the record page.
        }
      }
      await load();
    } finally {
      setBusyId(null);
    }
  }

  if (error) return <p style={styles.error}>{error}</p>;
  if (items === null) return <p style={styles.muted}>{t('sync.loading')}</p>;
  if (items.length === 0) return <p style={styles.muted}>{t('sync.empty')}</p>;

  return (
    <ul style={styles.list}>
      {items.map((c) => (
        <li key={c.id} style={styles.card}>
          <header style={styles.cardHead}>
            <div>
              <strong>{c.entityType}</strong>
              <span style={styles.muted}> · {c.entityId.slice(0, 8)}</span>
            </div>
            <span style={styles.muted}>
              {t('sync.detected', { date: new Date(c.detectedAt).toLocaleString() })}
            </span>
          </header>
          <div style={styles.field}>{t('sync.field')}: <code>{c.field}</code></div>
          <div style={styles.row}>
            <div style={styles.col}>
              <div style={styles.colHead}>{t('sync.serverVersion')}</div>
              <pre style={styles.value}>{format(c.currentValue)}</pre>
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => resolve(c, 'kept_current')}
                style={styles.btn}
              >
                {t('sync.keepServer')}
              </button>
            </div>
            <div style={styles.col}>
              <div style={styles.colHead}>{t('sync.yourChange')}</div>
              <pre style={styles.value}>{format(c.proposedValue)}</pre>
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => resolve(c, 'accepted_proposed')}
                style={{ ...styles.btn, ...styles.btnPrimary }}
              >
                {t('sync.overwrite')}
              </button>
            </div>
          </div>
          <div style={styles.muted}>
            {t('sync.baseValue')}: <code>{format(c.baseValue)}</code>
          </div>
        </li>
      ))}
    </ul>
  );
}

const styles: Record<string, React.CSSProperties> = {
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 16 },
  card: {
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  cardHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  field: { fontSize: 14 },
  row: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  col: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 10,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  colHead: { fontSize: 12, fontWeight: 600, color: 'var(--color-muted)' },
  value: {
    background: '#f9fafb',
    borderRadius: 4,
    padding: '6px 8px',
    margin: 0,
    fontSize: 13,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  btn: {
    background: 'transparent',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '6px 10px',
    fontSize: 13,
    cursor: 'pointer',
  },
  btnPrimary: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
  },
  muted: { color: 'var(--color-muted)', fontSize: 13 },
  error: { color: 'var(--color-danger)', fontSize: 14 },
};
