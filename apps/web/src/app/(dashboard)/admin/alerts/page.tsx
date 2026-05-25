import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AlertListClient } from './alert-list-client';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('alerts.metaTitle') };
}

export default async function AdminAlertsPage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('alerts.breadcrumb')}
        </p>
        <div style={styles.titleRow}>
          <div>
            <h1 style={styles.title}>{t('alerts.title')}</h1>
            <p style={styles.sub}>{t('alerts.subtitle')}</p>
          </div>
          <Link href="/admin/alerts/new" style={styles.addBtn}>
            {t('alerts.createAlert')}
          </Link>
        </div>
      </header>
      <AlertListClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  addBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, textDecoration: 'none', flexShrink: 0, marginTop: 4 },
};
