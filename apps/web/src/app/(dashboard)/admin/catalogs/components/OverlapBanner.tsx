'use client';

import React from 'react';
import { useTranslations } from 'next-intl';

interface OverlapBannerProps {
  overlaps: { catalogId: string; name: string | null; code: string; count: number }[];
  onOpenCatalog: (id: string) => void;
}

export function OverlapBanner(props: OverlapBannerProps): React.ReactElement | null {
  const { overlaps, onOpenCatalog } = props;
  const t = useTranslations('dashboardPages');

  if (overlaps.length === 0) return null;

  const visible = overlaps.slice(0, 3);
  const extra = overlaps.length - 3;

  return (
    <div className="overlap-banner">
      <i className="pi pi-info-circle" />
      <div>
        <b>{t('catalogs.workbench.overlapBannerTitle')}:</b>{' '}
        {t('catalogs.workbench.overlapShares')}{' '}
        {visible.map((o, i) => (
          <React.Fragment key={o.catalogId}>
            {i > 0 && ', '}
            <span
              className="overlap-link"
              onClick={() => onOpenCatalog(o.catalogId)}
              title={o.name ?? o.code}
            >
              {(o.name ?? o.code)} ({o.count})
            </span>
          </React.Fragment>
        ))}
        {extra > 0 && <span className="dim"> +{extra} more</span>}.{' '}
        {t('catalogs.workbench.overlapReview')}
      </div>
    </div>
  );
}
