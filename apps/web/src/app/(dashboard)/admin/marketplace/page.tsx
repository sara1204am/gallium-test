import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { MarketplaceClient } from './marketplace-client';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('marketplace.metaTitle') };
}

export default async function AdminMarketplacePage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('marketplace.breadcrumb')}
        </p>
        <h1 style={styles.title}>{t('marketplace.title')}</h1>
        <p style={styles.sub}>{t('marketplace.subtitle')}</p>
      </header>
      <MarketplaceClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  sub: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
};
