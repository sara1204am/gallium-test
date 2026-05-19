// Full-page fallback — shown when navigating directly to /admin/alerts/[id]
// (hard refresh, deep link, no-JS). Uses the same AlertDetailBody as the modal.
'use client';

import Link from 'next/link';
import { use } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AlertDetailBody } from '@/components/alerts/AlertDetailBody';

export default function AlertDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t      = useTranslations('adminPages');
  const router = useRouter();

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/admin/alerts">{t('alerts.breadcrumb')}</Link>
        </p>
      </header>
      <AlertDetailBody id={id} onClose={() => router.push('/admin/alerts')} />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page:   { maxWidth: 720, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb:  { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
};
