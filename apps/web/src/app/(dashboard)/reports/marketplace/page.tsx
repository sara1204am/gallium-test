import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { verifyAccessToken, type AccessClaims } from '@/server/auth/jwt';
import { COOKIE_NAMES } from '@/server/auth/cookies';
import { listPublishedTemplates, getReportTemplateCategories } from '@/server/services/report-marketplace.service';
import { MarketplaceGrid } from '@/components/reports/marketplace/MarketplaceGrid';

export default async function MarketplacePage() {
  const t = await getTranslations('reports.marketplace');
  const tRoot = await getTranslations('reports');

  // Same RSC auth pattern as the designer page: read claims for the
  // service-layer ACL check (`report:marketplace` read).
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAMES.access)?.value ?? '';
  let claims: AccessClaims;
  try {
    claims = await verifyAccessToken(token);
  } catch {
    throw new Error('unauthorized');
  }

  const [{ items }, categories] = await Promise.all([
    listPublishedTemplates({ limit: 48 }, { userId: claims.sub, roles: claims.roles }),
    getReportTemplateCategories(),
  ]);

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / <Link href="/reports">{tRoot('title')}</Link> / {t('title')}
        </p>
        <div style={styles.titleRow}>
          <div>
            <h1 style={styles.title}>{t('title')}</h1>
            <p className="text-muted-foreground mt-1 text-sm">{t('subtitle')}</p>
          </div>
        </div>
      </header>
      <MarketplaceGrid initialItems={items} categories={categories} />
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
