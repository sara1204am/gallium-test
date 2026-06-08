'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { DataBrowser } from '@/components/DataBrowser';
import type { BrowserColumn, DataPage, DataParams } from '@/components/DataBrowser/types';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { BugReportSLABadge } from './BugReportSLABadge';
import { BugReportDetailDrawer } from './BugReportDetailDrawer';
import { BugReportBulkActions } from './BugReportBulkActions';

interface BugReportRow {
  id: string;
  title: string;
  description: string;
  severity: string;
  priority: string | null;
  status: string;
  pageUrl: string | null;
  duplicateOf: string | null;
  assigneeEmail: string | null;
  createdAt: string;
  updatedAt: string;
  userId: string;
}

function severitySeverity(s: string): 'success' | 'warning' | 'danger' {
  return s === 'high' ? 'danger' : s === 'medium' ? 'warning' : 'success';
}

function statusSeverity(s: string): 'info' | 'success' | 'warning' | 'danger' | 'secondary' {
  if (s === 'resolved') return 'success';
  if (s === 'in_progress') return 'warning';
  if (s === 'closed') return 'secondary';
  if (s === 'escalated') return 'danger';
  return 'info';
}

function prioritySeverity(p: string | null): 'success' | 'info' | 'warning' | 'danger' | 'secondary' {
  if (p === 'low') return 'success';
  if (p === 'medium') return 'info';
  if (p === 'high') return 'warning';
  if (p === 'critical') return 'danger';
  return 'secondary';
}

export function BugReportsList() {
  const t = useTranslations('adminBugReports');
  const tStatus = useTranslations('adminBugReports.status');
  const tSeverity = useTranslations('adminBugReports.severity');
  const tPriority = useTranslations('adminBugReports.priority');
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [refreshToken, setRefreshToken] = useState(0);

  // WHY: DataBrowser uses TanStack Query keyed on (sort, filters, search,
  // pageSize) — bumping refreshToken alone never invalidates the query.
  // Invalidate the moduleId list scope directly to force a refetch.
  const refresh = useCallback(() => {
    setRefreshToken((n) => n + 1);
    queryClient.invalidateQueries({ queryKey: ['admin-bug-reports', 'list'] });
  }, [queryClient]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sel = params.get('selected');
    if (sel) setSelectedId(sel);
  }, []);

  useEffect(() => {
    const handler = () => refresh();
    window.addEventListener('bug-reporter:submitted', handler);
    return () => window.removeEventListener('bug-reporter:submitted', handler);
  }, [refresh]);

  const fetchData = useCallback(
    async (params: DataParams): Promise<DataPage<BugReportRow>> => {
      const search = new URLSearchParams();
      search.set('limit', String(params.limit));
      if (params.cursor) search.set('cursor', params.cursor);
      for (const [key, val] of Object.entries(params.filters ?? {})) {
        if (val !== undefined && val !== null && val !== '') search.set(key, String(val));
      }
      const res = await fetch(`/api/admin/bug-reports?${search.toString()}`, {
        credentials: 'same-origin',
      });
      if (!res.ok) return { rows: [], nextCursor: undefined };
      const body = (await res.json()) as { items: BugReportRow[]; nextCursor: string | null };
      return { rows: body.items, nextCursor: body.nextCursor ?? undefined };
    },
    // refreshToken intentionally part of deps so list re-runs on bulk updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refreshToken],
  );

  const columns = useMemo<BrowserColumn<BugReportRow>[]>(
    () => [
      {
        key: 'createdAt',
        header: t('columns.createdAt'),
        width: 160,
        render: (v) => <span className="text-xs">{new Date(String(v)).toLocaleString()}</span>,
        sortable: true,
      },
      {
        key: 'title',
        header: t('columns.title'),
        render: (_v, row) => (
          <span className="flex items-center gap-2">
            {row.duplicateOf && <Tag value="dup" style={{ background: '#7c3aed', color: '#fff' }} />}
            <span className="truncate">{row.title}</span>
          </span>
        ),
      },
      {
        key: 'severity',
        header: t('columns.severity'),
        width: 100,
        render: (v) => <Tag value={tSeverity(String(v))} severity={severitySeverity(String(v))} />,
        filterable: true,
        filterType: 'select',
        filterOptions: [
          { label: tSeverity('low'), value: 'low' },
          { label: tSeverity('medium'), value: 'medium' },
          { label: tSeverity('high'), value: 'high' },
        ],
      },
      {
        key: 'priority',
        header: t('columns.priority'),
        width: 100,
        render: (v) => {
          if (!v) return <span className="text-color-secondary">—</span>;
          const p = String(v);
          return <Tag value={tPriority(p)} severity={prioritySeverity(p)} />;
        },
      },
      {
        key: 'status',
        header: t('columns.status'),
        width: 120,
        render: (v) => {
          const s = String(v);
          return (
            <Tag
              value={tStatus(s)}
              severity={statusSeverity(s)}
              style={s === 'escalated' ? { background: '#7c3aed', color: '#fff' } : undefined}
            />
          );
        },
        filterable: true,
        filterType: 'select',
        filterOptions: [
          { label: tStatus('open'), value: 'open' },
          { label: tStatus('in_progress'), value: 'in_progress' },
          { label: tStatus('resolved'), value: 'resolved' },
          { label: tStatus('closed'), value: 'closed' },
          { label: tStatus('escalated'), value: 'escalated' },
        ],
      },
      {
        key: 'assigneeEmail',
        header: t('columns.assigneeEmail'),
        width: 200,
        render: (v) => (v ? <span className="text-sm">{String(v)}</span> : <span className="text-color-secondary">—</span>),
      },
      {
        key: 'sla',
        header: t('columns.sla'),
        width: 100,
        render: (_v, row) => <BugReportSLABadge createdAt={row.createdAt} />,
      },
    ],
    [t, tStatus, tSeverity, tPriority],
  );

  return (
    <div className="flex flex-col gap-2">
      {selectedIds.length > 0 && (
        <BugReportBulkActions
          selectedIds={selectedIds}
          onClear={() => setSelectedIds([])}
          onCompleted={() => {
            setSelectedIds([]);
            refresh();
          }}
        />
      )}
      <DataBrowser<BugReportRow>
        moduleId="admin-bug-reports"
        columns={columns}
        fetchData={fetchData}
        exportFilename="bug-reports"
        viewModes={['table', 'kanban']}
        onRowClick={(row: BugReportRow) => setSelectedId(row.id)}
        syncUrl
      />
      <BugReportDetailDrawer
        bugReportId={selectedId}
        onHide={() => setSelectedId(null)}
        onUpdated={refresh}
      />
    </div>
  );
}
