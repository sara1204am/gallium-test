// Full-page fallback — shown when navigating directly to /admin/consent/[id]
// (hard refresh, deep link, no-JS). Uses the same ConsentDetailBody as the modal.
'use client';

import Link from 'next/link';
import { use } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ConsentDetailBody } from '@/components/consent/ConsentDetailBody';

export default function ConsentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id }  = use(params);
  const t      = useTranslations('adminPages');
  const router = useRouter();

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link>{' / '}
          <Link href="/admin/consent">{t('consent.breadcrumb')}</Link>
        </p>
        <h1 style={styles.title}>{t('consent.detailTitle')}</h1>
      </header>
      <ConsentDetailBody id={id} onClose={() => router.push('/admin/consent')} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:   { maxWidth: 800, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb:  { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  title:  { margin: '4px 0 0', fontSize: 22, fontWeight: 600 },
};
