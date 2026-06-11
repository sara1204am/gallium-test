'use client';

// Dashboard Builder — widget loading / empty / error states.
//
// Faithful port of the prototype `LoadingState` / `EmptyState` / `ErrorState`
// (tmp/dashboard/dashboard/widgets.jsx). User-visible strings go through
// `useTranslations('dashboardPages.builder')`; English source text is the
// prototype copy (listed in the i18n key manifest for Wave 6).

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { Skeleton } from 'primereact/skeleton';

import type { WidgetKind } from '@ga10/shared';

/** Kind-aware loading skeleton (kpi / chart / list / feed shapes). */
export function LoadingSkeleton({ kind }: { kind: WidgetKind }): React.JSX.Element {
  if (kind === 'kpi') {
    return (
      <div style={{ padding: '2px 0' }}>
        <Skeleton width="55%" height="30px" style={{ marginBottom: 10 }} />
        <Skeleton width="70%" height="11px" style={{ marginBottom: 16 }} />
        <Skeleton width="100%" height="30px" />
      </div>
    );
  }
  if (kind === 'chart') {
    return <Skeleton width="100%" height="170px" />;
  }
  // list / feed / custom
  return (
    <div>
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          style={{ display: 'flex', gap: 11, alignItems: 'center', padding: '9px 0' }}
        >
          <Skeleton
            shape="circle"
            width="30px"
            height="30px"
            borderRadius="8px"
            style={{ flex: '0 0 auto' }}
          />
          <div style={{ flex: 1 }}>
            <Skeleton width="65%" height="11px" style={{ marginBottom: 7 }} />
            <Skeleton width="40%" height="9px" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** "No data yet" empty state. */
export function EmptyState(): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  return (
    <div className="wstate empty">
      <i className="pi pi-inbox" />
      <div className="wstate__title">{t('states.emptyTitle')}</div>
      <div className="wstate__sub">{t('states.emptySub')}</div>
    </div>
  );
}

/** "Couldn't load data" error state with a Retry action. */
export function ErrorState({ onRetry }: { onRetry?: () => void }): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');
  return (
    <div className="wstate error">
      <i className="pi pi-exclamation-triangle" />
      <div className="wstate__title">{t('states.errorTitle')}</div>
      <div className="wstate__sub">{t('states.errorSub')}</div>
      <Button
        label={t('states.retry')}
        icon="pi pi-refresh"
        outlined
        size="small"
        onClick={onRetry}
        style={{ marginTop: 4 }}
      />
    </div>
  );
}
