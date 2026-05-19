'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { listConsentAgreements, type ConsentAgreement } from '@/lib/api/consent';
import { ApiError } from '@/lib/api/client';

export function ConsentListClient() {
  const t = useTranslations('adminPages');

  const { data: rows, isLoading, error } = useQuery<ConsentAgreement[], Error>({
    queryKey: ['consent-agreements'],
    queryFn: listConsentAgreements,
  });

  if (isLoading) return <p style={styles.muted}>{t('consent.loading')}</p>;
  if (error) return <div style={styles.error}>{error instanceof ApiError ? `Error ${error.status}: ${error.code}` : 'Failed to load.'}</div>;
  if (!rows || rows.length === 0) return <p style={styles.muted}>{t('consent.noAgreements')}</p>;

  return (
    <table style={styles.table}>
      <thead>
        <tr>
          <th style={styles.th}>{t('consent.columns.versionId')}</th>
          <th style={styles.th}>{t('consent.columns.translations')}</th>
          <th style={styles.th}>{t('consent.columns.acceptances')}</th>
          <th style={styles.th}>{t('consent.columns.status')}</th>
          <th style={styles.th}>{t('consent.columns.created')}</th>
          <th style={styles.th} />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} style={styles.tr}>
            <td style={styles.td}><code style={styles.code}>{row.versionId}</code></td>
            <td style={styles.td}>{row.translations.length}</td>
            <td style={styles.td}>{row._count.acceptances}</td>
            <td style={styles.td}>
              <span style={{ ...styles.badge, ...(row.isActive ? { background: '#d1fae5', color: '#065f46' } : { background: '#f1f5f9', color: '#64748b' }) }}>
                {row.isActive ? t('consent.status.active') : t('consent.status.inactive')}
              </span>
            </td>
            <td style={styles.td}>{new Date(row.createdAt).toLocaleDateString()}</td>
            <td style={{ ...styles.td, textAlign: 'right' }}>
              <Link href={`/admin/consent/${row.id}`} style={styles.manageLink}>
                {t('consent.actions.manage')}
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const styles: Record<string, React.CSSProperties> = {
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '2px solid var(--color-border)', color: 'var(--color-muted)', fontWeight: 500, fontSize: 13 },
  tr: { borderBottom: '1px solid var(--color-border)', cursor: 'pointer' },
  td: { padding: '10px', verticalAlign: 'middle' },
  code: { fontFamily: 'monospace', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '2px 6px', fontSize: 12 },
  badge: { display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 500 },
  manageLink: { display: 'inline-block', background: 'transparent', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '4px 10px', fontSize: 13, cursor: 'pointer', textDecoration: 'none', color: 'var(--color-fg)' },
};
