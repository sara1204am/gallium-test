'use client';

import { useEffect, useState } from 'react';
import { getOrg, type OrgRow } from '@/lib/api/organization';

export function ActivityDetailClient({ id }: { id: string }) {
  const [row, setRow] = useState<OrgRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getOrg('activities', id)
      .then(setRow)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [id]);

  if (error) return <p style={{ color: '#b91c1c' }}>{error}</p>;
  if (!row) return <p style={{ color: 'var(--color-muted)' }}>Loading…</p>;

  return (
    <div>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>
        {row.name} <span style={{ opacity: 0.5, fontSize: 15 }}>({row.code})</span>
      </h1>
      <dl style={{ marginTop: 16, fontSize: 13 }}>
        <dt style={{ color: 'var(--color-muted)' }}>Status</dt>
        <dd style={{ margin: '0 0 8px' }}>{row.status ? 'Active' : 'Inactive'}</dd>
        <dt style={{ color: 'var(--color-muted)' }}>Icon</dt>
        <dd style={{ margin: '0 0 8px' }}>{row.icon ?? '—'}</dd>
      </dl>
    </div>
  );
}
