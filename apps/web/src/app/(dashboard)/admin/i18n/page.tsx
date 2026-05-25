import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { I18nClient } from './i18n-client';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('i18n.metaTitle') };
}

export default async function AdminI18nPage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('i18n.breadcrumb')}
        </p>
        <h1 style={styles.title}>{t('i18n.title')}</h1>
        <p style={styles.sub}>{t('i18n.subtitle')}</p>
      </header>
      <I18nClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  sub: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
};
