import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ForgeClient } from './forge-client';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('forge.metaTitle') };
}

export default async function AdminForgePage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('forge.breadcrumb')}
        </p>
        <h1 style={styles.title}>{t('forge.title')}</h1>
        <p style={styles.sub}>{t('forge.subtitle')}</p>
      </header>
      <ForgeClient />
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
