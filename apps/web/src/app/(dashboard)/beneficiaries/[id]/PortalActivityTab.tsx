'use client';

// Staff-side "Portal Activity" tab — placeholder until Phase 7 delivers the
// full activity log pipeline.
import { useTranslations } from 'next-intl';

export function PortalActivityTab({ beneficiaryId: _beneficiaryId }: { beneficiaryId: string }) {
  const t = useTranslations('beneficiaries.portalAccount');

  return (
    <div style={styles.container}>
      <p style={styles.placeholder}>{t('activityPlaceholder')}</p>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { padding: '24px 0' },
  placeholder: {
    color: 'var(--color-muted)',
    fontSize: 14,
    fontStyle: 'italic',
    margin: 0,
    background: '#f8fafc',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '16px 20px',
  },
};
