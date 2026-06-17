import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { BeneficiaryListClient } from './beneficiary-list-client';
import { ReportButton } from '@/components/reports/viewer/ReportButton';

export const metadata = { title: 'Beneficiaries — Gallium' };

export default async function BeneficiariesPage() {
  const t = await getTranslations('dashboardPages');
  const tReports = await getTranslations('reports.examples');
  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / {t('beneficiaries.title')}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('beneficiaries.title')}</h1>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <ReportButton
              reportSlug="roster-beneficiarios-oficina"
              label={tReports('roster.action')}
              output="pdf"
            />
            <Link href="/beneficiaries/new" style={styles.addBtn}>
              {t('beneficiaries.addBtn')}
            </Link>
          </div>
        </div>
      </header>
      <div style={styles.browserWrapper}>
        <BeneficiaryListClient />
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '24px 20px 0' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 16, flexShrink: 0 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  addBtn: {
    background: 'var(--color-primary)',
    color: 'var(--color-primary-fg)',
    border: 'none',
    borderRadius: 'var(--radius)',
    padding: '8px 14px',
    fontSize: 14,
    fontWeight: 500,
    textDecoration: 'none',
  },
  browserWrapper: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
};
