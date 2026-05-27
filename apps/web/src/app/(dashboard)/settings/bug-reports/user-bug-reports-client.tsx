'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { Dialog } from 'primereact/dialog';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';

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

function prioritySeverity(priority: string | null): TagSeverity {
  switch (priority) {
    case 'low': return 'success';
    case 'medium': return 'info';
    case 'high': return 'warning';
    case 'critical': return 'danger';
    default: return 'secondary';
  }
}

export function UserBugReportsClient() {
  const t = useTranslations('bugReporter.history');
  const tStatus = useTranslations('adminBugReports.status');
  const tPriority = useTranslations('adminBugReports.priority');
  const [rows, setRows] = useState<UserBugRow[] | null>(null);
  const [error, setError] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<UserBugDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    fetch('/api/user/bug-reports?limit=50', { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error('http');
        const body = (await r.json()) as { items: UserBugRow[] };
        setRows(body.items);
        setError(false);
      })
      .catch(() => setError(true));
  }, [reloadKey]);

  useEffect(() => {
    const handler = () => setReloadKey((k) => k + 1);
    window.addEventListener('bug-reporter:submitted', handler);
    return () => window.removeEventListener('bug-reporter:submitted', handler);
  }, []);

  useEffect(() => {
    if (!openId) {
      setDetail(null);
      setDetailError(false);
      return;
    }
    setDetailLoading(true);
    setDetailError(false);
    fetch(`/api/user/bug-reports/${openId}`, { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error('http');
        const body = (await r.json()) as UserBugDetail;
        setDetail(body);
      })
      .catch(() => setDetailError(true))
      .finally(() => setDetailLoading(false));
  }, [openId]);

  if (rows === null && !error) return <ProgressSpinner style={{ width: 40, height: 40 }} />;
  if (error) return <Message severity="error" text={t('errorLoad')} />;
  if (rows && rows.length === 0) return <Message severity="info" text={t('empty')} />;

  return (
    <>
      <DataTable
        value={rows ?? []}
        dataKey="id"
        sortField="createdAt"
        sortOrder={-1}
      >
        <Column
          style={{ width: '3rem' }}
          body={(r: UserBugRow) => (
            <Button
              icon="pi pi-chevron-right"
              text
              rounded
              size="small"
              aria-label={t('openDetail')}
              tooltip={t('openDetail')}
              tooltipOptions={{ position: 'right' }}
              onClick={() => setOpenId(r.id)}
              type="button"
            />
          )}
        />
        <Column field="title" header={t('columnTitle')} />
        <Column
          field="createdAt"
          header={t('columnDate')}
          body={(r) => new Date(r.createdAt).toLocaleString()}
        />
        <Column
          field="status"
          header={t('columnStatus')}
          body={(r) => <Tag value={tStatus(r.status)} severity={statusSeverity(r.status) ?? undefined} />}
        />
        <Column
          field="priority"
          header={t('columnPriority')}
          body={(r) =>
            r.priority ? (
              <Tag value={tPriority(r.priority)} severity={prioritySeverity(r.priority) ?? undefined} />
            ) : (
              '—'
            )
          }
        />
      </DataTable>

      <Dialog
        visible={openId !== null}
        onHide={() => setOpenId(null)}
        modal
        dismissableMask
        header={detail?.title ?? t('detailTitle')}
        style={{ width: 'min(720px, 95vw)' }}
      >
        {detailLoading && (
          <div className="flex justify-center py-8">
            <ProgressSpinner style={{ width: 40, height: 40 }} />
          </div>
        )}
        {detailError && <Message severity="error" text={t('errorLoad')} />}
        {detail && !detailLoading && !detailError && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Tag value={tStatus(detail.status)} severity={statusSeverity(detail.status) ?? undefined} />
              {detail.priority && (
                <Tag
                  value={tPriority(detail.priority)}
                  severity={prioritySeverity(detail.priority) ?? undefined}
                />
              )}
              <span className="text-xs text-color-secondary ms-auto">
                {new Date(detail.createdAt).toLocaleString()}
              </span>
            </div>

            <section>
              <h4 className="text-sm font-medium mb-1">{t('description')}</h4>
              <p className="whitespace-pre-wrap text-sm bg-surface-50 p-3 rounded">
                {detail.description}
              </p>
            </section>

            {detail.steps?.trim() && (
              <section>
                <h4 className="text-sm font-medium mb-1">{t('steps')}</h4>
                <pre className="text-xs bg-surface-50 p-3 rounded whitespace-pre-wrap font-mono">
                  {detail.steps}
                </pre>
              </section>
            )}

            {detail.pageUrl && (
              <section>
                <h4 className="text-sm font-medium mb-1">{t('pageUrl')}</h4>
                <code className="text-xs break-all">{detail.pageUrl}</code>
              </section>
            )}

            {detail.screenshotUrl && (
              <section>
                <h4 className="text-sm font-medium mb-1">{t('screenshot')}</h4>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={detail.screenshotUrl}
                  alt="screenshot"
                  className="max-w-full rounded border border-surface-200"
                />
              </section>
            )}

            {detail.recordingUrl && (
              <section>
                <h4 className="text-sm font-medium mb-1">{t('recording')}</h4>
                <video
                  controls
                  className="max-w-full rounded border border-surface-200"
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
