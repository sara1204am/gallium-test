'use client';

import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';

// Reports (D6/R4): design-only in v1 — the report engine ships with the
// unmerged `feat/reports-development` branch. The tab shows the intended
// surface + an info banner so the slot is visible but honest about its status.
export function ReportsTab() {
  const t = useTranslations('beneficiaries.reports');
  return (
    <div>
      <div className="mb-4">
        <h2 className="m-0 text-[17px] font-bold">{t('title')}</h2>
        <p className="m-0 mt-1 text-[13.5px] text-[var(--color-muted)]">{t('desc')}</p>
      </div>
      <div className="mb-4 flex items-center gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-[13.5px] text-sky-900">
        <i className="pi pi-info-circle" aria-hidden />
        <span>{t('banner')}</span>
      </div>
      <EmptyState icon="pi pi-chart-bar" title={t('emptyTitle')} description={t('emptyBody')} />
    </div>
  );
}
