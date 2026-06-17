'use client';

import { useEffect, useState } from 'react';
import { getOrg, type OrgRow } from '@/lib/api/organization';
import { LinkManager } from '../../_org/LinkManager';
import { RequiredDocsManager } from '../../_org/RequiredDocsManager';

export function ServiceDetailClient({ id }: { id: string }) {
  const [row, setRow] = useState<OrgRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getOrg('services', id)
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
      <LinkManager
        parent="services"
        parentId={id}
        kind="activities"
        title="Activities"
        targetField="activityId"
        attachPlaceholder="Activity id to attach"
      />
      <RequiredDocsManager parent="services" parentId={id} />
    </div>
  );
}
