'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { DataBrowser } from '@/components/DataBrowser';
import type { DataParams, DataPage } from '@/components/DataBrowser/types';
import { useBugReportColumns } from './_browser-schema';
import type { BugReportRow } from './_browser-schema';
import BugReportDetailDrawer from './BugReportDetailDrawer';
import BugReportBulkActions from './BugReportBulkActions';

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

export function BugReportsClient() {
  const t = useTranslations('adminBugReports');
  const columns = useBugReportColumns();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<BugReportRow>> => {
      const searchParams = new URLSearchParams();
      if (params.cursor) searchParams.set('cursor', String(params.cursor));
      if (params.limit) searchParams.set('limit', String(params.limit));
      if (params.sort) searchParams.set('_sort', `${params.sort.field}:${params.sort.dir}`);
      if (params.search) searchParams.set('title', params.search);

      const filters = params.filters ?? {};
      if (filters.status) searchParams.set('status', String(filters.status));
      if (filters.severity) searchParams.set('severity', String(filters.severity));
      if (filters.priority) searchParams.set('priority', String(filters.priority));

      const res = await fetch(`/api/admin/bug-reports?${searchParams}`, {
        credentials: 'include',
        headers: { 'x-csrf-token': getCsrf() },
      });

      if (!res.ok) throw new Error('Failed to fetch');
      const data = await res.json();
      return { rows: data.rows, nextCursor: data.nextCursor };
    },
    [],
  );

  return (
    <>
      <BugReportBulkActions
        selectedIds={selectedIds}
        onClear={() => setSelectedIds([])}
      />
      <DataBrowser<BugReportRow>
        moduleId="bug-reports"
        columns={columns}
        fetchData={fetchData}
        rowKey="id"
        showCheckboxes
        onSelectionChange={(ids) => setSelectedIds(ids)}
        onRowClick={(row) => setSelectedId(row.id)}
        exportFilename="bug-reports"
        viewModes={['table', 'kanban']}
        kanbanGroupBy="status"
        syncUrl
        emptyStateCta={{ label: t('title'), href: '/admin/bug-reports' }}
      />
      {selectedId && (
        <BugReportDetailDrawer
          bugReportId={selectedId}
          onClose={() => setSelectedId(null)}
        />
      )}
    </>
  );
}
