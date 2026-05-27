'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Sidebar } from 'primereact/sidebar';
import { TabView, TabPanel } from 'primereact/tabview';
import { Tag } from 'primereact/tag';
import { Panel } from 'primereact/panel';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import type { BugReportStatus } from '@ga10/shared';
import { getCsrfToken } from '@/lib/api/client';
import { BugReportSLABadge } from './BugReportSLABadge';
import { BugReportStatusChanger } from './BugReportStatusChanger';
import { BugReportStatusHistory } from './BugReportStatusHistory';
import { BugReportCommentsSection } from './BugReportCommentsSection';
import { BugReportAssignmentSection } from './BugReportAssignmentSection';
import { BugReportEscalateButton } from './BugReportEscalateButton';
import { BugReportExportButton } from './BugReportExportButton';
import { BugReportDuplicateMerge } from './BugReportDuplicateMerge';

interface DetailRow {
  id: string;
  title: string;
  description: string;
  steps: string | null;
  severity: string;
  priority: string | null;
  status: BugReportStatus;
  pageUrl: string | null;
  userAgent: string | null;
  duplicateOf: string | null;
  createdAt: string;
  screenshotUrl: string | null;
  recordingUrl: string | null;
  history: Array<{ id: string; fromStatus: string; toStatus: string; createdAt: string; firstName: string | null; lastName: string | null }>;
  assignments?: Array<{ assigneeEmail: string; assigneeName: string | null; assignedAt: string }>;
}

interface BugReportDetailDrawerProps {
  bugReportId: string | null;
  onHide: () => void;
  onUpdated?: () => void;
}

export function BugReportDetailDrawer({ bugReportId, onHide, onUpdated }: BugReportDetailDrawerProps) {
  const t = useTranslations('adminBugReports');
  const tStatus = useTranslations('adminBugReports.status');
  const [row, setRow] = useState<DetailRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!bugReportId) return;
    setRow(null);
    setError(null);
    try {
      const r = await fetch(`/api/admin/bug-reports/${bugReportId}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('http');
      const body = (await r.json()) as DetailRow;
      setRow(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'unknown');
    }
  }, [bugReportId]);

  useEffect(() => {
    if (bugReportId) load();
  }, [bugReportId, load]);

  const changeStatus = useCallback(
    async (next: BugReportStatus) => {
      if (!row) return;
      try {
        const csrf = getCsrfToken();
        const res = await fetch(`/api/admin/bug-reports/${row.id}/status`, {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
          body: JSON.stringify({ status: next }),
        });
        if (!res.ok) throw new Error('http');
        load();
        onUpdated?.();
      } catch {
        // toast handled at row level
      }
    },
    [row, load, onUpdated],
  );

  return (
    <Sidebar
      visible={!!bugReportId}
      position="right"
      onHide={onHide}
      style={{ width: 640 }}
      header={
        row ? (
          <div className="flex items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2">
              <span className="text-sm font-mono">#{row.id.slice(0, 8)}</span>
              <span className="text-xs text-color-secondary">{new Date(row.createdAt).toLocaleDateString()}</span>
              <BugReportSLABadge createdAt={row.createdAt} />
            </div>
          </div>
        ) : null
      }
    >
      {!row && !error && (
        <div className="flex justify-center py-8">
          <ProgressSpinner style={{ width: 40, height: 40 }} />
        </div>
      )}
      {error && <Message severity="error" text={error} />}
      {row && (
        <div className="flex flex-col gap-3 h-full">
          {row.duplicateOf && (
            <Message
              severity="info"
              text={t('detail.duplicateBanner', { id: row.duplicateOf.slice(0, 8) })}
              className="w-full"
              style={{ background: 'rgba(124, 58, 237, 0.1)', borderColor: '#7c3aed' }}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Tag value={tStatus(row.status)} style={row.status === 'escalated' ? { background: '#7c3aed', color: '#fff' } : undefined} />
            <Tag value={row.severity} />
            {row.priority && <Tag value={row.priority} severity="info" />}
            <BugReportExportButton bugReportId={row.id} />
            <BugReportEscalateButton bugReportId={row.id} currentStatus={row.status} onEscalated={() => { load(); onUpdated?.(); }} />
            <BugReportDuplicateMerge bugReportId={row.id} currentDuplicateOf={row.duplicateOf} onUpdated={() => { load(); onUpdated?.(); }} />
          </div>

          <h3 className="text-lg font-semibold">{row.title}</h3>

          <TabView>
            <TabPanel header={t('detail.tabDetail')}>
              <section className="flex flex-col gap-3">
                <div>
                  <h4 className="text-sm font-medium">{t('detail.description')}</h4>
                  <p className="text-sm whitespace-pre-wrap bg-surface-50 p-3 rounded">{row.description}</p>
                </div>
                {row.steps && (
                  <div>
                    <h4 className="text-sm font-medium">{t('detail.steps')}</h4>
                    <ol className="list-decimal pl-5 text-sm whitespace-pre-wrap">
                      {row.steps.split('\n').filter(Boolean).map((s, i) => (
                        <li key={i}>{s.replace(/^\s*\d+[\.\)]\s*/, '')}</li>
                      ))}
                    </ol>
                  </div>
                )}
                <div>
                  <h4 className="text-sm font-medium">Evidence</h4>
                  {row.screenshotUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={row.screenshotUrl} alt={t('detail.screenshot')} className="max-w-full rounded border border-surface-200" />
                  ) : null}
                  {row.recordingUrl ? (
                    <video controls className="max-w-full max-h-[400px] rounded border border-surface-200 mt-2" src={row.recordingUrl}>
                      <track kind="captions" />
                    </video>
                  ) : null}
                  {!row.screenshotUrl && !row.recordingUrl && (
                    <p className="text-sm text-color-secondary">{t('detail.evidenceNone')}</p>
                  )}
                </div>
                <Panel header={t('previewTechnicalInfo' as never) ?? 'Technical info'} toggleable collapsed>
                  <dl className="text-xs grid grid-cols-[8rem_1fr] gap-y-1">
                    <dt className="text-color-secondary">{t('detail.pageUrl')}</dt>
                    <dd className="break-all font-mono">{row.pageUrl}</dd>
                    <dt className="text-color-secondary">{t('detail.userAgent')}</dt>
                    <dd className="break-all font-mono">{row.userAgent}</dd>
                  </dl>
                </Panel>
                <Panel header={t('assignment.title')} toggleable>
                  <BugReportAssignmentSection
                    bugReportId={row.id}
                    initial={row.assignments?.[0] ?? null}
                  />
                </Panel>
              </section>
            </TabPanel>

            <TabPanel header={t('detail.tabComments')}>
              <BugReportCommentsSection bugReportId={row.id} />
            </TabPanel>

            <TabPanel header={t('detail.tabHistory')}>
              <BugReportStatusHistory bugReportId={row.id} history={row.history} />
            </TabPanel>
          </TabView>

          <div className="border-t border-surface-200 pt-3 mt-auto">
            <BugReportStatusChanger current={row.status} onChange={changeStatus} />
          </div>
        </div>
      )}
    </Sidebar>
  );
}
