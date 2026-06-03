'use client';

import { useTranslations } from 'next-intl';
import type { AnonymizerStats } from '@/lib/api/anonymizer';

interface Props {
  stats: AnonymizerStats | null;
  onViewAll: () => void;
  onViewFailed: () => void;
}

export function StatsDashboard({ stats, onViewAll, onViewFailed }: Props): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const rate = stats?.successRate ?? 0;
  const rateColor = rate >= 90 ? 'var(--success)' : rate >= 70 ? 'var(--amber)' : 'var(--danger)';
  const rateBg = rate >= 90 ? 'var(--success-soft-2)' : rate >= 70 ? 'var(--amber-soft-2)' : 'var(--danger-soft-2)';

  return (
    <div className="card stat-strip">
      <div className="stat-strip__cell stat-card--click" data-testid="stat-total" onClick={onViewAll} style={{ cursor: 'pointer' }}>
        <div className="stat-card__icon" style={{ background: 'var(--primary-soft)', color: 'var(--color-primary)' }}>
          <i className="pi pi-database" />
        </div>
        <div className="grow">
          <div className="stat-card__value" style={{ fontSize: 22 }}>{stats ? stats.total.toLocaleString() : '—'}</div>
          <div className="stat-card__label">{t('stats.total')}</div>
        </div>
        <i className="pi pi-arrow-up-right muted" style={{ fontSize: 12 }} />
      </div>

      <div className="stat-strip__cell" data-testid="stat-last30">
        <div className="stat-card__icon" style={{ background: '#dbeafe', color: '#1d4ed8' }}>
          <i className="pi pi-calendar" />
        </div>
        <div>
          <div className="stat-card__value" style={{ fontSize: 22 }}>{stats ? stats.last30 : '—'}</div>
          <div className="stat-card__label">{t('stats.last30')}</div>
        </div>
      </div>

      <div className="stat-strip__cell" data-testid="stat-top">
        <div className="stat-card__icon" style={{ background: '#ede9fe', color: '#7c3aed' }}>
          <i className="pi pi-list" />
        </div>
        <div>
          <div className="mono" style={{ fontSize: 12.5 }}>
            {stats && stats.topFields.length ? stats.topFields.map((f) => f.name).join(' · ') : t('stats.noData')}
          </div>
          <div className="stat-card__label">{t('stats.top')}</div>
        </div>
      </div>

      <div className="stat-strip__cell stat-card--click" data-testid="stat-rate" onClick={onViewFailed} style={{ cursor: 'pointer' }}>
        <div className="stat-card__icon" style={{ background: rateBg, color: rateColor }}>
          <i className="pi pi-check-circle" />
        </div>
        <div className="grow">
          <div className="stat-card__value" style={{ fontSize: 22, color: rateColor }}>{stats ? `${rate}%` : '—'}</div>
          <div className="stat-card__label">{t('stats.rate')}</div>
        </div>
        <i className="pi pi-arrow-up-right muted" style={{ fontSize: 12 }} />
      </div>
    </div>
  );
}
