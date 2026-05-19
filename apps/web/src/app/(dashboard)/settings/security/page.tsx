import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { SecurityClient } from './security-client';

export default async function SecurityPage() {
  const t = await getTranslations('dashboardPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div>
          <p style={styles.crumb}>
            <Link href="/">Gallium</Link> / {t('settings.heading')}
          </p>
          <h1 style={styles.title}>{t('settings.security.title')}</h1>
        </div>
      </header>
      <SecurityClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
};
