'use client';

import { useTranslations } from 'next-intl';

export function SuperadminBadge() {
  const t = useTranslations('adminPages.systemSettings');
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626',
      fontSize: 12, padding: '6px 12px', borderRadius: 'var(--radius, 6px)',
    }}>
      <i className="pi pi-lock" style={{ fontSize: 11 }} />
      {t('superadminBadge')}
    </span>
  );
}
