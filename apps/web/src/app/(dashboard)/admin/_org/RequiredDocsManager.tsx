'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  attachRequiredDoc,
  detachRequiredDoc,
  listRequiredDocs,
  toggleRequiredDoc,
  type RequiredDocLink,
} from '@/lib/api/docs-hours';

const btn: React.CSSProperties = { border: '1px solid var(--color-border)', borderRadius: 6, padding: '3px 8px', fontSize: 12, cursor: 'pointer', background: 'transparent' };

export function RequiredDocsManager({ parent, parentId }: { parent: 'centers' | 'services'; parentId: string }) {
  const [rows, setRows] = useState<RequiredDocLink[]>([]);
  const [dmsDefId, setDmsDefId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRows(await listRequiredDocs(parent, parentId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [parent, parentId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section style={{ marginTop: 16 }}>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 8px' }}>Required documents</h3>
      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input
          value={dmsDefId}
          onChange={(e) => setDmsDefId(e.target.value)}
          placeholder="Document type id"
          style={{ flex: 1, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}
        />
        <button
          type="button"
          disabled={busy || !dmsDefId.trim()}
          onClick={() => run(async () => { await attachRequiredDoc(parent, parentId, dmsDefId.trim()); setDmsDefId(''); })}
          style={{ ...btn, background: 'var(--color-primary)', color: 'var(--color-primary-fg,#fff)', border: 'none', padding: '6px 14px' }}
        >
          Add
        </button>
      </div>
      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>—</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r) => (
            <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13, opacity: r.status ? 1 : 0.55 }}>
              <span style={{ flex: 1 }}>{r.docDef?.name ?? r.dmsDefId}</span>
              <button type="button" style={btn} disabled={busy} onClick={() => run(() => toggleRequiredDoc(parent, parentId, r.id, !r.status))}>
                {r.status ? 'Disable' : 'Enable'}
              </button>
              <button type="button" style={{ ...btn, color: '#b91c1c' }} disabled={busy} onClick={() => run(() => detachRequiredDoc(parent, parentId, r.id))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
