'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AppDialog } from '@/components/ui/AppDialog';
import { TabMenu } from 'primereact/tabmenu';
import { Tag } from 'primereact/tag';
import { Panel } from 'primereact/panel';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import { useToast } from '@/context/ToastContext';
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

interface AssignmentRow {
  assigneeEmail: string;
  assigneeName: string | null;
  assignedAt: string;
}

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
  assignments?: AssignmentRow[];
}

interface BugReportDetailDrawerProps {
  bugReportId: string | null;
  onHide: () => void;
  onUpdated?: () => void;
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

function severitySeverity(severity: string): TagSeverity {
  switch (severity) {
    case 'low': return 'success';
    case 'medium': return 'warning';
    case 'high': return 'danger';
    default: return 'secondary';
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

export function BugReportDetailDrawer({ bugReportId, onHide, onUpdated }: BugReportDetailDrawerProps) {
  const t = useTranslations('adminBugReports');
  const tStatus = useTranslations('adminBugReports.status');
  const tSev = useTranslations('adminBugReports.severity');
  const tPriority = useTranslations('adminBugReports.priority');
  const tToast = useTranslations('adminBugReports.toast');
  const [row, setRow] = useState<DetailRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState(0);
  const toast = useToast();

  // Reset to first tab when a different bug is opened.
  useEffect(() => {
    setActiveTab(0);
  }, [bugReportId]);

  const fetchRow = useCallback(async (): Promise<DetailRow | null> => {
    if (!bugReportId) return null;
    try {
      const r = await fetch(`/api/admin/bug-reports/${bugReportId}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('http');
      return (await r.json()) as DetailRow;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'unknown');
      return null;
    }
  }, [bugReportId]);

  useEffect(() => {
    if (!bugReportId) {
      setRow(null);
      setError(null);
      return;
    }
    setRow(null);
    setError(null);
    fetchRow().then((data) => {
      if (data) setRow(data);
    });
  }, [bugReportId, fetchRow]);

  const refetch = useCallback(async () => {
    const data = await fetchRow();
    if (data) setRow(data);
  }, [fetchRow]);

  const showToast = useCallback(
    (severity: 'success' | 'info' | 'warn' | 'error', summary: string, detail?: string) => {
      if (severity === 'success') toast.success(summary, detail);
      else if (severity === 'error') toast.error(summary, detail);
      else if (severity === 'warn') toast.warn(summary, detail);
      else toast.info(summary, detail);
    },
    [toast],
  );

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
        showToast('success', tToast('statusUpdated', { status: tStatus(next) }));
        await refetch();
        onUpdated?.();
      } catch {
        showToast('error', tToast('statusUpdateFailed'));
      }
    },
    [row, refetch, onUpdated, showToast, tToast, tStatus],
  );

  const onAssigned = useCallback(
    async (assignment: AssignmentRow) => {
      showToast(
        'success',
        tToast('assignmentSent', { email: assignment.assigneeEmail }),
        tToast('assignmentEmailNotice'),
      );
      await refetch();
      onUpdated?.();
    },
    [refetch, onUpdated, showToast, tToast],
  );

  const tabModel = [
    { label: t('detail.tabDetail') },
    { label: t('detail.tabComments') },
    { label: t('detail.tabHistory') },
  ];

  const header = row ? (
    <div className="flex flex-col gap-3 w-full min-w-0">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-sm font-mono">#{row.id.slice(0, 8)}</span>
        <span className="text-xs text-color-secondary">
          {new Date(row.createdAt).toLocaleDateString()}
        </span>
        <BugReportSLABadge createdAt={row.createdAt} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tag value={tStatus(row.status)} severity={statusSeverity(row.status) ?? undefined} />
        <Tag value={tSev(row.severity)} severity={severitySeverity(row.severity) ?? undefined} />
        {row.priority && (
          <Tag
            value={tPriority(row.priority)}
            severity={prioritySeverity(row.priority) ?? undefined}
          />
        )}
        <span className="ms-auto flex flex-wrap gap-2">
          <BugReportExportButton bugReportId={row.id} />
          <BugReportEscalateButton
            bugReportId={row.id}
            currentStatus={row.status}
            onEscalated={async () => {
              showToast('success', tToast('escalated'));
              await refetch();
              onUpdated?.();
            }}
          />
          <BugReportDuplicateMerge
            bugReportId={row.id}
            currentDuplicateOf={row.duplicateOf}
            onUpdated={async () => {
              await refetch();
              onUpdated?.();
            }}
          />
        </span>
      </div>
      <h3 className="text-lg font-semibold truncate">{row.title}</h3>
      <TabMenu
        model={tabModel}
        activeIndex={activeTab}
        onTabChange={(e) => setActiveTab(e.index)}
      />
    </div>
  ) : null;

  const footer = row ? (
    <BugReportStatusChanger current={row.status} onChange={changeStatus} />
  ) : null;

  return (
    <>
      {/* Local Toast ref removed: useToast() drives the global PrimeReact
          toast container mounted in apps/web/src/components/Providers.tsx. */}
      <AppDialog
        visible={!!bugReportId}
        onHide={onHide}
        header={header}
        footer={footer}
        modal
        dismissableMask
        className="bug-reporter-panel bug-report-detail-dialog"
        style={{ width: 'min(820px, 96vw)', height: 'min(90vh, 900px)' }}
        contentStyle={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      >
        {!row && !error && (
          <div className="flex justify-center py-8">
            <ProgressSpinner style={{ width: 40, height: 40 }} />
          </div>
        )}
        {error && <Message severity="error" text={error} />}
        {row && (
          <div className="flex flex-col gap-3 flex-1 min-h-0 overflow-y-auto pr-1">
            {row.duplicateOf && (
              <Message
                severity="info"
                text={t('detail.duplicateBanner', { id: row.duplicateOf.slice(0, 8) })}
                className="w-full"
              />
            )}

            {activeTab === 0 && (
              <section className="flex flex-col gap-3">
                <div>
                  <h4 className="text-sm font-medium mb-1">{t('detail.description')}</h4>
                  <p className="text-sm whitespace-pre-wrap bg-surface-50 p-3 rounded">{row.description}</p>
                </div>
                {row.steps && (
                  <div>
                    <h4 className="text-sm font-medium mb-1">{t('detail.steps')}</h4>
                    <ol className="list-decimal pl-5 text-sm whitespace-pre-wrap">
                      {row.steps.split('\n').filter(Boolean).map((s, i) => (
                        <li key={i}>{s.replace(/^\s*\d+[\.\)]\s*/, '')}</li>
                      ))}
                    </ol>
                  </div>
                )}
                <div>
                  <h4 className="text-sm font-medium mb-1">{t('detail.evidence')}</h4>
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
                <Panel header={t('detail.technicalInfo')} toggleable collapsed>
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
                    onAssigned={onAssigned}
                  />
                </Panel>
              </section>
            )}

            {activeTab === 1 && <BugReportCommentsSection bugReportId={row.id} />}

            {activeTab === 2 && (
              <BugReportStatusHistory
                bugReportId={row.id}
                history={row.history}
                assignments={row.assignments ?? []}
              />
            )}
          </div>
        )}
      </AppDialog>
    </>
  );
}
