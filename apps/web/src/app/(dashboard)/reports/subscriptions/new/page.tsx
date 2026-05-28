import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import SubscriptionWizard from '@/components/reports/subscription/SubscriptionWizard';

export default async function NewSubscriptionPage() {
  const t = await getTranslations('reports.subscriptions');
  const tRoot = await getTranslations('reports');

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/reports">{tRoot('title')}</Link> / <Link href="/reports/subscriptions">{t('title')}</Link> / {t('create')}
        </p>
        <div style={styles.titleRow}>
          <div>
            <h1 style={styles.title}>{t('create')}</h1>
            <p className="text-muted-foreground mt-1 text-sm">{t('createDesc')}</p>
          </div>
        </div>
      </header>

      <SubscriptionWizard />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 1200, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
};
