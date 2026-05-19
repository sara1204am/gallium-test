import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { VerifyClient } from './verify-client';

export const dynamic = 'force-dynamic';

export default async function PortalVerifyPage() {
  const t = await getTranslations('accessPages');
  return (
    <main style={styles.page}>
      <div style={styles.card}>
        <Suspense fallback={<p style={styles.loading}>{t('portalVerify.checkingLink')}</p>}>
          <VerifyClient />
        </Suspense>
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: '100vh',
    display: 'grid',
    placeItems: 'center',
    padding: '24px',
    background: '#f9fafb',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    boxShadow: 'var(--shadow-sm)',
    padding: 24,
  },
  loading: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
};
