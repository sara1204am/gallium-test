// Full-page fallback for /admin/alerts/[id] — the alert detail view shown on
// hard refresh / deep link / no-JS. Uses the same AlertDetailBody +
// AlertDetailActions as the @modal interceptor, wrapped in page chrome.
'use client';

import { use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AlertDetailBody } from '@/components/alerts/AlertDetailBody';
import { AlertDetailActions } from '@/components/alerts/AlertDetailActions';

export default function AlertDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations('adminPages.alerts');
  const router = useRouter();

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/admin/alerts">{t('breadcrumb')}</Link>
        </p>
      </header>
      <AlertDetailBody id={id} />
      <div style={{ marginTop: 24 }}>
        <AlertDetailActions id={id} showClose={false} onDeleted={() => router.push('/admin/alerts')} />
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 760, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
};
