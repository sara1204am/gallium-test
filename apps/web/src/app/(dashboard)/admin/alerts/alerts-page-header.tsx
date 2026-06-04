'use client';

// Page header for /admin/alerts — breadcrumb, title/subtitle and the "Create
// alert" button. Ported from the prototype's list header. The Create button
// uses router navigation to the @modal route (intercepted on soft-nav).

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/alerts/Icon';

export function AlertsPageHeader() {
  const t = useTranslations('adminPages.alerts');
  const router = useRouter();

  return (
    <div style={{ flex: '0 0 auto' }}>
      <div className="g-breadcrumb">
        {/* biome-ignore lint/a11y/useValidAnchor: non-navigating breadcrumb crumb, styled via .g-breadcrumb a to match the prototype */}
        <a>Gallium</a>
        <span className="sep">/</span>
        {/* biome-ignore lint/a11y/useValidAnchor: non-navigating breadcrumb crumb, styled via .g-breadcrumb a to match the prototype */}
        <a>{t('breadcrumbAdmin')}</a>
        <span className="sep">/</span>
        <span>{t('breadcrumb')}</span>
      </div>
      <div className="g-page-head">
        <div>
          <h1 className="g-page-title">{t('title')}</h1>
          <div className="g-page-sub">{t('subtitle')}</div>
        </div>
        <button type="button" className="g-btn g-btn-primary" onClick={() => router.push('/admin/alerts/new')}>
          <Icon name="plus" size={17} stroke={2.4} />
          {t('createAlert')}
        </button>
      </div>
      <hr className="g-divider" />
    </div>
  );
}
