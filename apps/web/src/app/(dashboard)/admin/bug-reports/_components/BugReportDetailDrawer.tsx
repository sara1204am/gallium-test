'use client';

import { useCallback, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Sidebar } from 'primereact/sidebar';
import { TabView, TabPanel } from 'primereact/tabview';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { Panel } from 'primereact/panel';
import { Galleria } from 'primereact/galleria';
import { ProgressSpinner } from 'primereact/progressspinner';
import { Message } from 'primereact/message';
import BugReportCommentsSection from './BugReportCommentsSection';
import BugReportAssignmentSection from './BugReportAssignmentSection';
import BugReportStatusChanger from './BugReportStatusChanger';
import BugReportStatusHistory from './BugReportStatusHistory';
import BugReportSLABadge from './BugReportSLABadge';
import BugReportDuplicateMerge from './BugReportDuplicateMerge';
import BugReportExportButton from './BugReportExportButton';

const STATUS_COLORS: Record<string, string> = {
  open: '#3b82f6',
  in_progress: '#d97706',
  resolved: '#16a34a',
  closed: '#6b7280',
  escalated: '#7c3aed',
};

const PRIORITY_COLORS: Record<string, string> = {
  low: '#3b82f6',
  medium: '#d97706',
  high: '#dc2626',
  critical: '#7c3aed',
};

const SEVERITY_COLORS: Record<string, string> = {
  low: '#16a34a',
  medium: '#d97706',
  high: '#dc2626',
};

interface Props {
  bugReportId: string;
  onClose: () => void;
}

export default function BugReportDetailDrawer({ bugReportId, onClose }: Props) {
  const t = useTranslations('adminBugReports');
  const queryClient = useQueryClient();

  const {
    data: report,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['bugReport', bugReportId],
    queryFn: async () => {
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to fetch');
      return res.json();
    },
    enabled: !!bugReportId,
  });

  const { data: media } = useQuery({
    queryKey: ['bugReportMedia', bugReportId],
    queryFn: async () => {
      const res = await fetch(`/api/admin/bug-reports/${bugReportId}/media`, {
        credentials: 'include',
      });
      if (!res.ok) return { screenshotUrl: null, recordingUrl: null };
      return res.json();
    },
    enabled: !!bugReportId,
  });

  const handleStatusChanged = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['bugReport', bugReportId] });
  }, [queryClient, bugReportId]);

  const galleriaImages = useMemo(() => {
    const images: { itemImageSrc: string; alt: string }[] = [];
    if (media?.screenshotUrl) {
      images.push({ itemImageSrc: media.screenshotUrl, alt: t('detail.screenshot') });
    }
    return images;
  }, [media, t]);

  const header = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BugReportSLABadge createdAt={report?.createdAt ?? new Date().toISOString()} />
          <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>
            {report?.id ? report.id.slice(0, 8) : '...'}
          </span>
          {report?.createdAt && (
            <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>
              {new Date(report.createdAt).toLocaleDateString()}
            </span>
          )}
        </div>
        <Button
          icon="pi pi-times"
          rounded
          text
          size="small"
          onClick={onClose}
          aria-label="Cerrar"
        />
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <Button
          icon="pi pi-user-plus"
          size="small"
          text
          label={t('actions.assign')}
          onClick={() => {
            const el = document.getElementById('tab-detail');
            el?.scrollIntoView({ behavior: 'smooth' });
          }}
        />
        <BugReportExportButton bugReportId={bugReportId} />
        {report && !report.duplicateOf && (
          <BugReportDuplicateMerge bugReportId={bugReportId} onMerged={handleStatusChanged} />
        )}
      </div>
    </div>
  );

  if (error) {
    return (
      <Sidebar
        visible
        position="right"
        style={{ width: '640px' }}
        onHide={onClose}
        header={header}
        modal={false}
        dismissable
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 24 }}>
          <Message severity="error" text={t('error.loading')} />
          <Button label={t('error.retry')} icon="pi pi-refresh" onClick={() => refetch()} size="small" />
        </div>
      </Sidebar>
    );
  }

  return (
    <Sidebar
      visible
      position="right"
      style={{ width: '640px' }}
      onHide={onClose}
      header={header}
      modal={false}
      dismissable
    >
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
          <ProgressSpinner style={{ width: 40, height: 40 }} />
        </div>
      ) : report ? (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div style={{ flex: 1, overflow: 'auto' }}>
            {report.duplicateOf && (
              <Message
                severity="info"
                text={t('duplicate.banner', { id: report.duplicateOf.slice(0, 8) })}
                style={{ marginBottom: 12 }}
              />
            )}

            <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
              {report.priority && (
                <Tag
                  value={t(`priority.${report.priority}`)}
                  style={{
                    background: PRIORITY_COLORS[report.priority] ?? '#6b7280',
                    color: '#fff',
                  }}
                />
              )}
              {report.severity && (
                <Tag
                  value={t(`severity.${report.severity}`)}
                  style={{
                    background: SEVERITY_COLORS[report.severity] ?? '#6b7280',
                    color: '#fff',
                  }}
                />
              )}
            </div>

            <TabView>
              <TabPanel header={t('tabs.detail')}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{report.title}</h3>

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)', marginBottom: 4 }}>
                      {t('detail.description')}
                    </div>
                    <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>
                      {report.description || '\u2014'}
                    </div>
                  </div>

                  {report.steps && (
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)', marginBottom: 4 }}>
                        {t('detail.steps')}
                      </div>
                      <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>
                        {report.steps}
                      </div>
                    </div>
                  )}

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)', marginBottom: 8 }}>
                      {t('detail.evidence')}
                    </div>
                    {galleriaImages.length > 0 && (
                      <Galleria
                        value={galleriaImages}
                        numVisible={1}
                        item={(item) => (
                          <img
                            src={(item as { itemImageSrc: string }).itemImageSrc}
                            alt={(item as { alt: string }).alt}
                            style={{ width: '100%', maxHeight: 400, objectFit: 'contain', borderRadius: 8 }}
                          />
                        )}
                        style={{ maxWidth: '100%' }}
                        showThumbnails={false}
                        showIndicators={galleriaImages.length > 1}
                      />
                    )}
                    {media?.recordingUrl && (
                      <div style={{ marginTop: 8 }}>
                        <video
                          controls
                          src={media.recordingUrl}
                          style={{
                            width: '100%',
                            maxHeight: 400,
                            borderRadius: 8,
                            background: '#000',
                          }}
                        />
                      </div>
                    )}
                    {galleriaImages.length === 0 && !media?.recordingUrl && (
                      <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>{'\u2014'}</span>
                    )}
                  </div>

                  {report.recentActions && Array.isArray(report.recentActions) && report.recentActions.length > 0 && (
                    <Panel header={t('detail.recentActions')} toggleable collapsed>
                      <div style={{ fontSize: 12, maxHeight: 200, overflow: 'auto' }}>
                        <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                          {JSON.stringify(report.recentActions, null, 2)}
                        </pre>
                      </div>
                    </Panel>
                  )}

                  {report.consoleErrors && Array.isArray(report.consoleErrors) && report.consoleErrors.length > 0 && (
                    <Panel header={t('detail.consoleErrors')} toggleable collapsed>
                      <div style={{ fontSize: 12, maxHeight: 200, overflow: 'auto' }}>
                        {report.consoleErrors.map((err: Record<string, unknown>, i: number) => (
                          <div
                            key={i}
                            style={{
                              padding: '6px 8px',
                              marginBottom: 4,
                              borderRadius: 4,
                              background: '#fef2f2',
                              border: '1px solid #fecaca',
                              fontSize: 11,
                            }}
                          >
                            <span style={{ fontWeight: 500 }}>
                              {typeof err.type === 'string'
                                ? t(`consoleError.${err.type}`, {
                                    defaultValue: err.type,
                                  })
                                : 'Error'}
                            </span>
                            {typeof err.message === 'string' && (
                              <span style={{ marginLeft: 8 }}>{err.message}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </Panel>
                  )}

                  <Panel header={t('detail.technicalInfo')} toggleable collapsed>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                      {report.pageUrl && (
                        <div>
                          <span style={{ fontWeight: 500, color: 'var(--color-muted)' }}>
                            {t('detail.pageUrl')}:
                          </span>{' '}
                          {report.pageUrl}
                        </div>
                      )}
                      {report.userAgent && (
                        <div>
                          <span style={{ fontWeight: 500, color: 'var(--color-muted)' }}>
                            {t('detail.userAgent')}:
                          </span>{' '}
                          {report.userAgent}
                        </div>
                      )}
                      <div>
                        <span style={{ fontWeight: 500, color: 'var(--color-muted)' }}>ID:</span>{' '}
                        {report.id}
                      </div>
                    </div>
                  </Panel>

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)', marginBottom: 8 }}>
                      {t('columns.assigneeEmail')}
                    </div>
                    <BugReportAssignmentSection
                      bugReportId={bugReportId}
                      assignments={report.assignments}
                    />
                  </div>
                </div>
              </TabPanel>

              <TabPanel header={t('tabs.comments')}>
                <div style={{ paddingTop: 8 }}>
                  <BugReportCommentsSection
                    bugReportId={bugReportId}
                    comments={report.comments ?? []}
                  />
                </div>
              </TabPanel>

              <TabPanel header={t('tabs.history')}>
                <div style={{ paddingTop: 8 }}>
                  <BugReportStatusHistory history={report.history ?? []} />
                </div>
              </TabPanel>
            </TabView>
          </div>

          <div
            style={{
              borderTop: '1px solid var(--color-border)',
              padding: '10px 0',
              marginTop: 12,
            }}
          >
            <BugReportStatusChanger
              bugReportId={bugReportId}
              currentStatus={report.status}
              onStatusChanged={handleStatusChanged}
            />
          </div>
        </div>
      ) : null}
    </Sidebar>
  );
}
