// Full-page fallback — shown when navigating directly to /admin/alerts/new
// (hard refresh, deep link, no-JS). Same AlertForm body as the modal route.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AlertForm } from '@/components/alerts/AlertForm';

export default function NewAlertPage() {
  const t      = useTranslations('adminPages');
  const router = useRouter();

  function onDone() {
    router.push('/admin/alerts');
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link>{' / '}
          <Link href="/admin/alerts">{t('alerts.breadcrumb')}</Link>{' / '}
          {t('alerts.new')}
        </p>
        <h1 style={styles.title}>{t('alerts.createTitle')}</h1>
      </header>
      <AlertForm onDone={onDone} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:   { maxWidth: 640, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb:  { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title:  { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
};
