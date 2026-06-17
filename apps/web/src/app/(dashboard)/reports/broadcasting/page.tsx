import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import BroadcastingList from './BroadcastingList';

export default async function BroadcastingPage() {
  const t = await getTranslations('reports.broadcasting');
  const tRoot = await getTranslations('reports');

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/reports">{tRoot('title')}</Link> / {t('title')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('title')}</h1>
          <Link href="/reports/broadcasting/new" style={styles.addBtn}>
            {t('create')}
          </Link>
        </div>
      </header>

      <BroadcastingList />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { padding: '24px 20px 48px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 16 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  addBtn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
    fontWeight: 500,
    textDecoration: 'none',
  },
};
