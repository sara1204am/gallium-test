'use client';

// Form Engine — PivotStatusBadge.
//
// Fetches the form's pivot data-source descriptor from
// GET /api/form-engine/workbench-forms/[formDefinitionId]/data-source
// and renders a PrimeReact Tag reflecting `refreshStatus`. When the form has
// no pivot yet (404) the component renders nothing.
//
// Statuses:
//   ok         → success  "Fresh"
//   pending    → warning  "Pending"
//   refreshing → info     "Refreshing..."
//   failed     → danger   "Failed" + tooltip with error detail
//
// A small refresh button calls POST …/export to re-trigger the pivot build.

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { Tooltip } from 'primereact/tooltip';

type RefreshStatus = 'ok' | 'pending' | 'refreshing' | 'failed';

interface DataSourceDescriptor {
  queryKey: string;
  label: string;
  source: string;
  viewName: string;
  columns: Array<{ key: string; label: string; type: string }>;
  lastRefreshedAt: string | null;
  refreshStatus: RefreshStatus;
  error?: string | null;
}

export interface PivotStatusBadgeProps {
  formDefinitionId: string;
}

const STATUS_SEVERITY: Record<
  RefreshStatus,
  'success' | 'warning' | 'info' | 'danger'
> = {
  ok: 'success',
  pending: 'warning',
  refreshing: 'info',
  failed: 'danger',
};

export function PivotStatusBadge({ formDefinitionId }: PivotStatusBadgeProps) {
  const t = useTranslations('formEngine.pivot');
  const [descriptor, setDescriptor] = useState<DataSourceDescriptor | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const tooltipId = `pivot-badge-${formDefinitionId}`;

  async function fetchDescriptor() {
    try {
      const res = await fetch(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formDefinitionId)}/data-source`,
        { credentials: 'include' },
      );
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) {
        // Non-404 error: treat as pending/unknown — don't crash.
        return;
      }
      const data: DataSourceDescriptor = await res.json() as DataSourceDescriptor;
      setDescriptor(data);
    } catch {
      // Network error — silently ignore (component is non-critical).
    }
  }

  useEffect(() => {
    void fetchDescriptor();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formDefinitionId]);

  // Trigger pivot rebuild by calling the export endpoint, then re-fetch.
  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      await fetch(
        `/api/form-engine/workbench-forms/${encodeURIComponent(formDefinitionId)}/responses/export`,
        { method: 'POST', credentials: 'include' },
      );
      await fetchDescriptor();
    } catch {
      // Silently ignore — status will update on next poll.
    } finally {
      setIsRefreshing(false);
    }
  }

  if (notFound || !descriptor) return null;

  const status = descriptor.refreshStatus;
  const severity = STATUS_SEVERITY[status] ?? 'warning';
  // 'ok' maps to the 'fresh' i18n key (messages define 'fresh', not 'ok').
  const labelKey = status === 'ok' ? 'fresh' : (status as 'pending' | 'refreshing' | 'failed');
  const label = t(labelKey);
  const isFailed = status === 'failed';

  return (
    <span className="fe-pivot-status-badge" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem' }}>
      {isFailed && (
        <Tooltip
          target={`#${tooltipId}`}
          content={descriptor.error ?? t('failed')}
        />
      )}
      <Tag
        id={isFailed ? tooltipId : undefined}
        severity={severity}
        value={`${t('status')}: ${label}`}
        style={{ cursor: isFailed ? 'help' : undefined }}
      />
      <Button
        icon={isRefreshing ? 'pi pi-spinner pi-spin' : 'pi pi-refresh'}
        rounded
        text
        size="small"
        aria-label={t('refresh')}
        onClick={() => void handleRefresh()}
        disabled={isRefreshing || status === 'refreshing'}
        style={{ padding: '0.125rem' }}
      />
    </span>
  );
}
