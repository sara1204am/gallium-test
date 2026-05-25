import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ResponsesClient } from './responses-client';
import { fullWidthPage } from '@/components/full-width-page';

export default async function FormResponsesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('dashboardPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/forms">{t('forms.title')}</Link> / {t('forms.responses.title')}
        </p>
        <h1 style={styles.title}>{t('forms.responses.title')}</h1>
        <p style={styles.caption}>{t('forms.responses.caption')}</p>
      </header>
      <ResponsesClient id={id} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: fullWidthPage,
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  caption: { margin: '8px 0 0', color: 'var(--color-muted)', fontSize: 14 },
};
