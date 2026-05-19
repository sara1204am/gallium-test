import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AiSettingsClient } from './ai-settings-client';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('adminPages');
  return { title: t('settings.ai.metaTitle') };
}

export default async function AiSettingsPage() {
  const t = await getTranslations('adminPages');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/admin">Admin</Link> / {t('settings.ai.breadcrumb')}
        </p>
        <h1 style={styles.title}>{t('settings.ai.title')}</h1>
        <p style={styles.caption}>{t('settings.ai.subtitle')}</p>
      </header>
      <AiSettingsClient />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 900, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 20, borderBottom: '1px solid var(--color-border)', marginBottom: 28 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title: { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
  caption: { margin: '8px 0 0', color: 'var(--color-muted)', fontSize: 14 },
};
