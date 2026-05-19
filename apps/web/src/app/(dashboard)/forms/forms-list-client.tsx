'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import { listForms, type FormSummary } from '@/lib/api/forms';

export function FormsListClient() {
  const t = useTranslations('dashboardPages');

  const { data: forms, isLoading, error } = useQuery<FormSummary[], Error>({
    queryKey: ['forms-list'],
    queryFn: () => listForms().then((r) => r.items),
  });

  if (error) return <p style={styles.error}>{error instanceof ApiError ? `Error: ${error.code}` : error.message}</p>;
  if (isLoading || !forms) return <p style={styles.muted}>{t('forms.loading')}</p>;
  if (forms.length === 0) return <p style={styles.muted}>{t('forms.empty')}</p>;

  return (
    <ul style={styles.list}>
      {forms.map((f) => (
        <li key={f.id} style={styles.item}>
          <div style={styles.itemBody}>
            <Link href={`/forms/${f.id}`} style={styles.itemTitle}>{f.name}</Link>
            {f.description && <p style={styles.itemDesc}>{f.description}</p>}
            <p style={styles.itemMeta}>v{f.version} · /{f.slug}</p>
          </div>
          <div style={styles.itemActions}>
            <Link href={`/forms/${f.id}`} style={styles.btn}>{t('forms.actions.fill')}</Link>
            <Link href={`/forms/${f.id}/responses`} style={styles.btnSecondary}>{t('forms.actions.responses')}</Link>
          </div>
        </li>
      ))}
    </ul>
  );
}

const styles: Record<string, React.CSSProperties> = {
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 },
  item: {
    display: 'flex',
    gap: 12,
    padding: 16,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    background: 'var(--color-bg)',
  },
  itemBody: { flex: 1 },
  itemTitle: { fontWeight: 600, fontSize: 16, color: 'var(--color-fg)' },
  itemDesc: { margin: '4px 0 0', color: 'var(--color-muted)', fontSize: 14 },
  itemMeta: { margin: '6px 0 0', color: 'var(--color-muted)', fontSize: 12 },
  itemActions: { display: 'flex', gap: 8, alignItems: 'center' },
  btn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    borderRadius: 'var(--radius)',
    padding: '6px 12px',
    fontSize: 13,
    textDecoration: 'none',
  },
  btnSecondary: {
    background: 'transparent',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '6px 12px',
    fontSize: 13,
    textDecoration: 'none',
  },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
};
