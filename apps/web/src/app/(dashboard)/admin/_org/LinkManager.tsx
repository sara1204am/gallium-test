'use client';

import { useCallback, useEffect, useState } from 'react';
import { attachLink, detachLink, listLinks, toggleLink, type OrgLinkRow } from '@/lib/api/organization';

interface Props {
  parent: 'centers' | 'services';
  parentId: string;
  kind: 'services' | 'offices' | 'activities';
  title: string;
  /** Which FK field on the link row holds the target id (for display). */
  targetField: 'serviceId' | 'officeId' | 'activityId';
  attachPlaceholder: string;
}

export function LinkManager({ parent, parentId, kind, title, targetField, attachPlaceholder }: Props) {
  const [rows, setRows] = useState<OrgLinkRow[]>([]);
  const [targetId, setTargetId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRows(await listLinks(parent, parentId, kind));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [parent, parentId, kind]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onAttach = async () => {
    if (!targetId.trim()) return;
    setBusy(true);
    try {
      await attachLink(parent, parentId, kind, targetId.trim());
      setTargetId('');
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onToggle = async (row: OrgLinkRow) => {
    setBusy(true);
    try {
      await toggleLink(parent, parentId, kind, row.id, !row.status);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const onDetach = async (row: OrgLinkRow) => {
    setBusy(true);
    try {
      await detachLink(parent, parentId, kind, row.id);
      await reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section style={{ marginTop: 16 }}>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 8px' }}>{title}</h3>
      {error && <p style={{ color: 'var(--color-danger, #b91c1c)', fontSize: 13 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          placeholder={attachPlaceholder}
          style={{ flex: 1, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}
        />
        <button type="button" onClick={onAttach} disabled={busy || !targetId.trim()} style={btnStyle}>
          Add
        </button>
      </div>
      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>—</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r) => (
            <li
              key={r.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 10px',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                fontSize: 13,
                opacity: r.status ? 1 : 0.55,
              }}
            >
              <code style={{ flex: 1 }}>{String(r[targetField] ?? r.id)}</code>
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>#{r.sortOrder}</span>
              <button type="button" onClick={() => onToggle(r)} disabled={busy} style={smallBtn}>
                {r.status ? 'Disable' : 'Enable'}
              </button>
              <button type="button" onClick={() => onDetach(r)} disabled={busy} style={{ ...smallBtn, color: '#b91c1c' }}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const btnStyle: React.CSSProperties = {
  background: 'var(--color-primary)',
  color: 'var(--color-primary-fg, #fff)',
  border: 'none',
  borderRadius: 6,
  padding: '6px 14px',
  fontSize: 13,
  fontWeight: 500,
  cursor: 'pointer',
};
const smallBtn: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid var(--color-border)',
  borderRadius: 6,
  padding: '3px 8px',
  fontSize: 12,
  cursor: 'pointer',
};
