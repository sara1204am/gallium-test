import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { SchemaStudioClient } from './schema-studio-client';
import { fullWidthPage } from '@/components/full-width-page';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('schemaStudio.metaTitle') };
}

export default async function AdminSchemaStudioPage() {
  // Dev-only surface — server-side gate. In prod the page is a 404; the API
  // routes return 403 via the service guard.
  if (process.env.NODE_ENV !== 'development') {
    notFound();
  }
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / Admin / {t('schemaStudio.breadcrumb')}
        </p>
        <h1 style={styles.title}>{t('schemaStudio.title')}</h1>
        <p style={styles.sub}>{t('schemaStudio.subtitle')}</p>
      </header>
      <SchemaStudioClient />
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
