'use client';

import { useCallback, useEffect, useState } from 'react';
import { createDocType, deleteDocType, listDocTypes, type DocType } from '@/lib/api/docs-hours';

const input: React.CSSProperties = { padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 };
const btn: React.CSSProperties = { ...input, cursor: 'pointer' };

export function DocTypesClient() {
  const [rows, setRows] = useState<DocType[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRows(await listDocTypes());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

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
    <div>
      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Document type name" style={{ ...input, flex: 1 }} />
        <button
          type="button"
          disabled={busy || !name.trim()}
          onClick={() => run(async () => { await createDocType(name.trim()); setName(''); })}
          style={{ ...btn, background: 'var(--color-primary)', color: 'var(--color-primary-fg,#fff)', border: 'none' }}
        >
          Add
        </button>
      </div>
      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>—</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r) => (
            <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}>
              <span style={{ flex: 1 }}>{r.name}</span>
              <code style={{ fontSize: 11, color: 'var(--color-muted)' }}>{r.id.slice(0, 8)}</code>
              <button type="button" disabled={busy} onClick={() => run(() => deleteDocType(r.id))} style={{ ...btn, color: '#b91c1c' }}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
