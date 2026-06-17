'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { requiredDocsByBeneficiary, type RequiredDocStatus } from '@/lib/api/docs-hours';

export function RequiredDocsTab({ beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('case.docs');
  const [rows, setRows] = useState<RequiredDocStatus[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    requiredDocsByBeneficiary(beneficiaryId)
      .then(setRows)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoaded(true));
  }, [beneficiaryId]);

  return (
    <div>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 8px' }}>{t('title')}</h3>
      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}
      {loaded && rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r) => (
            <li
              key={r.dmsDefId}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}
            >
              <span style={{ flex: 1 }}>{r.name}</span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 10,
                  background: r.uploaded ? '#dcfce7' : '#fee2e2',
                  color: r.uploaded ? '#166534' : '#991b1b',
                }}
              >
                {r.uploaded ? t('uploaded') : t('missing')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
