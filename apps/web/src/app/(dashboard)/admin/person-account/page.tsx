import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { PersonAccountClient } from './person-account-client';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('personAccount.metaTitle') };
}

export default async function AdminPersonAccountPage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('personAccount.breadcrumb')}
        </p>
        <h1 style={styles.title}>{t('personAccount.title')}</h1>
        <p style={styles.sub}>{t('personAccount.subtitle')}</p>
      </header>
      <PersonAccountClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 1000, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  sub: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
};
