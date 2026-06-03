'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { Skeleton } from 'primereact/skeleton';
import { Message } from 'primereact/message';
import { call, ApiError } from '@/lib/api/client';
import { EmptyState } from '@/components/EmptyState';

const PAGE_SIZE = 5;

interface UserBugRow {
  id: string;
  title: string;
  description: string;
  steps: string | null;
  status: string;
  severity: string;
  priority: string | null;
  pageUrl: string | null;
  createdAt: string;
}

interface UserBugDetail extends UserBugRow {
  screenshotUrl: string | null;
  recordingUrl: string | null;
  userAgent: string | null;
}

type TagSeverity = 'success' | 'info' | 'warning' | 'danger' | 'secondary' | null;

function statusSeverity(status: string): TagSeverity {
  switch (status) {
    case 'open': return 'info';
    case 'in_progress': return 'warning';
    case 'resolved': return 'success';
    case 'closed': return 'secondary';
    case 'escalated': return 'danger';
    default: return null;
  }
}

function severitySeverity(sev: string | null): TagSeverity {
  switch (sev) {
    case 'low': return 'secondary';
    case 'medium': return 'info';
    case 'high': return 'warning';
    case 'critical': return 'danger';
    default: return 'secondary';
  }
}

const fetchList = () =>
  call<{ items: UserBugRow[] }>('/api/user/bug-reports?limit=50').then((r) => r.items);

export function UserBugReportsClient() {
  const t = useTranslations('bugReporter.history');
  const tStatus = useTranslations('adminBugReports.status');
  const tPriority = useTranslations('adminBugReports.priority');
  const queryClient = useQueryClient();

  const listQuery = useQuery({ queryKey: ['bug-reports', 'mine'], queryFn: fetchList });
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reload the list when a new report is submitted elsewhere in the app.
  useEffect(() => {
    const handler = () => queryClient.invalidateQueries({ queryKey: ['bug-reports', 'mine'] });
    window.addEventListener('bug-reporter:submitted', handler);
    return () => window.removeEventListener('bug-reporter:submitted', handler);
  }, [queryClient]);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const detailQuery = useQuery({
    queryKey: ['bug-reports', 'detail', openId],
    queryFn: () => call<UserBugDetail>(`/api/user/bug-reports/${openId}`),
    enabled: openId !== null,
    retry: false,
  });

  if (listQuery.isPending) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: PAGE_SIZE }).map((_, i) => (
          <Skeleton key={i} width="100%" height="3rem" borderRadius="var(--radius)" />
        ))}
      </div>
    );
  }

  if (listQuery.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Message severity="error" text={t('errorLoad')} className="w-full justify-start" />
        <Button
          label={t('retry')}
          icon="pi pi-refresh"
          onClick={() => listQuery.refetch()}
          size="small"
          outlined
        />
      </div>
    );
  }

  const rows = listQuery.data ?? [];
  if (rows.length === 0) {
    return <EmptyState icon="pi pi-inbox" title={t('emptyTitle')} description={t('emptyDesc')} />;
  }

  const shown = rows.slice(0, visible);
  const detail = detailQuery.data;
  const detailNotFound = detailQuery.error instanceof ApiError && detailQuery.error.status === 404;

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 3000);
    } catch {
      /* clipboard unavailable — no-op */
    }
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)]">
        <DataTable
          value={shown}
          dataKey="id"
          sortField="createdAt"
          sortOrder={-1}
          selectionMode="single"
          onRowClick={(e) => setOpenId((e.data as UserBugRow).id)}
          rowClassName={() => 'cursor-pointer'}
        >
          <Column field="title" header={t('columnTitle')} />
          <Column
            field="status"
            header={t('columnStatus')}
            body={(r: UserBugRow) => (
              <Tag value={tStatus(r.status)} severity={statusSeverity(r.status) ?? undefined} />
            )}
          />
          <Column
            field="createdAt"
            header={t('columnDate')}
            body={(r: UserBugRow) => new Date(r.createdAt).toLocaleDateString()}
          />
          <Column
            style={{ width: '3rem' }}
            body={(r: UserBugRow) => (
              <Button
                icon="pi pi-chevron-right"
                text
                rounded
                size="small"
                aria-label={t('openDetail')}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setOpenId(r.id);
                }}
                type="button"
              />
            )}
          />
        </DataTable>
      </div>

      <div className="mt-4 flex justify-center">
        {visible < rows.length ? (
          <Button
            label={t('loadMore')}
            icon="pi pi-chevron-down"
            onClick={() => setVisible((v) => v + PAGE_SIZE)}
            size="small"
            outlined
          />
        ) : rows.length > PAGE_SIZE ? (
          <span className="text-xs text-[var(--color-muted)]">{t('end')}</span>
        ) : null}
      </div>

      <Dialog
        visible={openId !== null}
        onHide={() => setOpenId(null)}
        modal
        dismissableMask
        header={detail?.title ?? t('detailTitle')}
        style={{ width: 'min(720px, 95vw)' }}
      >
        {detailQuery.isPending && openId && (
          <div className="flex flex-col gap-3">
            <Skeleton width="30%" height="1.5rem" />
            <Skeleton width="100%" height="4rem" />
            <Skeleton width="100%" height="3rem" />
          </div>
        )}
        {detailNotFound && (
          <EmptyState
            icon="pi pi-exclamation-circle"
            title={t('notFound')}
            description={t('notFoundDesc')}
            action={<Button label={t('back')} onClick={() => setOpenId(null)} size="small" outlined />}
          />
        )}
        {detailQuery.isError && !detailNotFound && (
          <Message severity="error" text={t('errorLoad')} className="w-full justify-start" />
        )}
        {detail && !detailQuery.isPending && !detailQuery.isError && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Tag value={tStatus(detail.status)} severity={statusSeverity(detail.status) ?? undefined} />
              <Tag
                value={`${t('severity')}: ${detail.severity}`}
                severity={severitySeverity(detail.severity) ?? undefined}
              />
              <span className="ms-auto text-xs text-[var(--color-muted)]">
                {t('reported')} {new Date(detail.createdAt).toLocaleString()}
              </span>
            </div>

            <section>
              <h4 className="mb-1 text-sm font-medium text-[var(--color-fg)]">{t('description')}</h4>
              <p className="m-0 whitespace-pre-wrap rounded-[var(--radius)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-fg)]">
                {detail.description}
              </p>
            </section>

            {detail.steps?.trim() && (
              <section>
                <h4 className="mb-1 text-sm font-medium text-[var(--color-fg)]">{t('steps')}</h4>
                <pre className="m-0 whitespace-pre-wrap rounded-[var(--radius)] bg-[var(--color-surface)] p-3 font-mono text-xs text-[var(--color-fg)]">
                  {detail.steps}
                </pre>
              </section>
            )}

            {detail.pageUrl && (
              <section>
                <h4 className="mb-1 text-sm font-medium text-[var(--color-fg)]">{t('pageUrl')}</h4>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="break-all rounded-[var(--radius)] bg-[var(--color-surface)] px-2 py-1 text-xs">
                    {detail.pageUrl}
                  </code>
                  <Button
                    label={copied ? t('copied') : t('copyUrl')}
                    icon={copied ? 'pi pi-check' : 'pi pi-copy'}
                    onClick={() => detail.pageUrl && copyUrl(detail.pageUrl)}
                    size="small"
                    text
                  />
                </div>
              </section>
            )}

            {detail.userAgent && (
              <section>
                <h4 className="mb-1 text-sm font-medium text-[var(--color-fg)]">{t('environment')}</h4>
                <code className="break-all rounded-[var(--radius)] bg-[var(--color-surface)] px-2 py-1 text-xs">
                  {detail.userAgent}
                </code>
              </section>
            )}

            {detail.screenshotUrl && (
              <section>
                <h4 className="mb-1 text-sm font-medium text-[var(--color-fg)]">{t('screenshot')}</h4>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={detail.screenshotUrl}
                  alt={t('screenshot')}
                  className="max-w-full rounded border border-[var(--color-border)]"
                />
              </section>
            )}

            {detail.recordingUrl && (
              <section>
                <h4 className="mb-1 text-sm font-medium text-[var(--color-fg)]">{t('recording')}</h4>
                <video
                  controls
                  className="max-w-full rounded border border-[var(--color-border)]"
                  src={detail.recordingUrl}
                >
                  <track kind="captions" />
                </video>
              </section>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
