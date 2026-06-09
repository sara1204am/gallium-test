'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { AppDialog } from '@/components/ui/AppDialog';
import { Skeleton } from 'primereact/skeleton';
import { Message } from 'primereact/message';
import { call, ApiError } from '@/lib/api/client';
import { EmptyState } from '@/components/EmptyState';
import { Pill, type PillTone } from '../_components/Pill';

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
  updatedAt: string;
}

function fmtDate(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function relTime(iso: string, locale: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const mins = Math.round(diffMs / 60000);
  if (Math.abs(mins) < 60) return rtf.format(-mins, 'minute');
  const hrs = Math.round(mins / 60);
  if (Math.abs(hrs) < 24) return rtf.format(-hrs, 'hour');
  const days = Math.round(hrs / 24);
  if (Math.abs(days) < 30) return rtf.format(-days, 'day');
  return rtf.format(-Math.round(days / 30), 'month');
}

interface UserBugDetail extends UserBugRow {
  screenshotUrl: string | null;
  recordingUrl: string | null;
  userAgent: string | null;
}

function statusTone(status: string): PillTone {
  switch (status) {
    case 'open': return 'info';
    case 'in_progress': return 'warn';
    case 'resolved': return 'success';
    case 'closed': return 'neutral';
    case 'escalated': return 'danger';
    default: return 'neutral';
  }
}

function severityTone(sev: string | null): PillTone {
  switch (sev) {
    case 'low': return 'neutral';
    case 'medium': return 'info';
    case 'high': return 'warn';
    case 'critical': return 'danger';
    default: return 'neutral';
  }
}

const fetchList = () =>
  call<{ items: UserBugRow[] }>('/api/user/bug-reports?limit=50').then((r) => r.items);

export function UserBugReportsClient() {
  const t = useTranslations('bugReporter.history');
  const tStatus = useTranslations('adminBugReports.status');
  const locale = useLocale();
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
      {/* Desktop: table. Mobile (< md): collapses to cards below. */}
      <div className="hidden overflow-x-auto rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] md:block">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)] text-start text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              <th className="px-4 py-3">{t('columnTitle')}</th>
              <th className="px-4 py-3">{t('columnStatus')}</th>
              <th className="px-4 py-3 whitespace-nowrap">{t('columnDate')}</th>
              <th className="px-4 py-3 whitespace-nowrap">{t('columnUpdated')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr
                key={r.id}
                tabIndex={0}
                onClick={() => setOpenId(r.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setOpenId(r.id);
                }}
                className="cursor-pointer border-b border-[var(--color-border)] outline-none transition-colors last:border-0 hover:bg-[var(--color-surface)] focus:bg-[var(--color-surface)]"
              >
                <td className="px-4 py-3">
                  <div className="font-medium text-[var(--color-fg)]">{r.title}</div>
                  <div className="font-mono text-xs text-[var(--color-muted)]">#{r.id.slice(0, 8)}</div>
                </td>
                <td className="px-4 py-3">
                  <Pill tone={statusTone(r.status)} dot label={tStatus(r.status)} />
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-[var(--color-muted)]">
                  {fmtDate(r.createdAt, locale)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-[var(--color-muted)]">
                  {relTime(r.updatedAt, locale)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile (< md): card list */}
      <ul className="flex list-none flex-col gap-2 p-0 md:hidden">
        {shown.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => setOpenId(r.id)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-start"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-[var(--color-fg)]">{r.title}</span>
                <Pill tone={statusTone(r.status)} dot label={tStatus(r.status)} />
              </div>
              <div className="mt-1 font-mono text-xs text-[var(--color-muted)]">
                #{r.id.slice(0, 8)}
              </div>
              <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
                <span>
                  {t('columnDate')}: {fmtDate(r.createdAt, locale)}
                </span>
                <span>{relTime(r.updatedAt, locale)}</span>
              </div>
            </button>
          </li>
        ))}
      </ul>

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

      <AppDialog
        visible={openId !== null}
        onHide={() => setOpenId(null)}
        modal
        dismissableMask
        header={detail?.title ?? t('detailTitle')}
        style={{ width: 'min(720px, 95vw)' }}
        pt={{
          root: { className: 'dark:!border-[var(--color-border)]' },
          header: {
            className: 'dark:!bg-[var(--color-bg)] dark:!text-[var(--color-fg)] dark:!border-[var(--color-border)]',
          },
          content: { className: 'dark:!bg-[var(--color-bg)] dark:!text-[var(--color-fg)]' },
        }}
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
              <Pill tone={statusTone(detail.status)} dot label={tStatus(detail.status)} />
              <Pill tone={severityTone(detail.severity)} label={`${t('severity')}: ${detail.severity}`} />
              <span className="ms-auto text-xs text-[var(--color-muted)]">
                {t('reported')} {new Date(detail.createdAt).toLocaleString(locale)}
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
      </AppDialog>
    </>
  );
}
