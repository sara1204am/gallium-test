'use client';

import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import type { RecentActivityItem } from '@/lib/api/analytics';
import { fetchRecentTeamActivity } from '@/lib/api/analytics';
import { InsightsScaffold } from '../_lib/insights-scaffold';

// ── Date formatter ─────────────────────────────────────────────────────────────

const dtFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function formatWhen(iso: string): string {
  try {
    return dtFmt.format(new Date(iso));
  } catch {
    return iso;
  }
}

// ── Main component ─────────────────────────────────────────────────────────────

export function RecentActivityClient() {
  const t = useTranslations('insights.recentActivity');

  const { data, isLoading, isError } = useQuery<{ rows: RecentActivityItem[] }>({
    queryKey: ['insights', 'recent-activity'],
    queryFn: () => fetchRecentTeamActivity(50),
    staleTime: 30_000,
  });

  const rows = data?.rows ?? [];

  if (isError) {
    return <div style={{ color: 'var(--color-danger)' }}>{t('loadError')}</div>;
  }

  return (
    <InsightsScaffold scroll={false}>
      <div className="ins-table">
        <DataTable
          value={rows}
          loading={isLoading}
          size="small"
          stripedRows
          sortField="when"
          sortOrder={-1}
          paginator
          rows={25}
          scrollable
          scrollHeight="flex"
          emptyMessage={
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 0' }}>
              <i className="pi pi-list" style={{ fontSize: 28, color: 'var(--color-muted)', marginBottom: 6 }} />
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
            </div>
          }
          style={{ fontSize: 13 }}
        >
          <Column
            field="when"
            header={t('col.when')}
            body={(row: RecentActivityItem) => formatWhen(row.when)}
            sortable
            style={{ minWidth: 160 }}
          />
          <Column field="actor" header={t('col.actor')} style={{ minWidth: 140 }} />
          <Column field="module" header={t('col.module')} style={{ minWidth: 120 }} />
          <Column field="action" header={t('col.action')} style={{ minWidth: 120 }} />
          <Column
            field="target"
            header={t('col.target')}
            body={(row: RecentActivityItem) => row.target ?? '—'}
            style={{ minWidth: 140 }}
          />
        </DataTable>
      </div>
    </InsightsScaffold>
  );
}
