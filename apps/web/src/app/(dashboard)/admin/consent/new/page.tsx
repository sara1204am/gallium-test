// Full-page fallback — shown when navigating directly to /admin/consent/new
// (hard refresh, deep link, no-JS). Uses the same ConsentForm body as the modal.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ConsentForm } from '@/components/consent/ConsentForm';

export default function NewConsentPage() {
  const t      = useTranslations('adminPages');
  const router = useRouter();

  function onDone() {
    router.push('/admin/consent');
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link>{' / '}
          <Link href="/admin/consent">{t('consent.breadcrumb')}</Link>{' / '}
          {t('consent.new')}
        </p>
        <h1 style={styles.title}>{t('consent.newTitle')}</h1>
      </header>
      <ConsentForm onDone={onDone} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:   { maxWidth: 640, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb:  { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title:  { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
};
