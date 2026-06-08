'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { restoreVersion, retryVersionSync } from '@/lib/api/translations';
import { PublishDialog } from '../_components/modals/PublishDialog';
import { Btn, Icon, type IconName } from '../_components/ui';
import { EmptyState } from '../_components/empty-states/EmptyState';
import { ConfirmDialog } from '../_components/modals/ConfirmDialog';
import { useTranslationsToast } from '../_hooks/useTranslationsToast';

type SyncStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';

interface VersionRow {
  id: string;
  versionNumber: number;
  label: string | null;
  status: 'DRAFT' | 'PUBLISHED';
  publishedAt: string | null;
  publishedBy: string | null;
  keyCount: number;
  syncStatus: SyncStatus;
  syncError: string | null;
  createdAt: string;
}

export interface VersionsClientProps {
  initialVersions: VersionRow[];
  pendingDrafts: number;
}

const SYNC_CFG: Record<SyncStatus, { bg: string; text: string; icon: IconName }> = {
  COMPLETED: { bg: '#ecfdf5', text: '#15803d', icon: 'check' },
  FAILED: { bg: '#fef2f2', text: '#b91c1c', icon: 'alertTriangle' },
  PENDING: { bg: '#f9fafb', text: '#6b7280', icon: 'clock' },
  IN_PROGRESS: { bg: '#eff6ff', text: '#1d4ed8', icon: 'refresh' },
};

function SyncBadge({ status, label }: { status: SyncStatus; label: string }) {
  const c = SYNC_CFG[status] ?? SYNC_CFG.PENDING;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 8px',
        borderRadius: 5,
        background: c.bg,
        color: c.text,
        fontSize: 11,
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      <Icon name={c.icon} size={11} color="currentColor" />
      {label}
    </span>
  );
}

export function VersionsClient({ initialVersions, pendingDrafts }: VersionsClientProps) {
  const router = useRouter();
  const t = useTranslations('translationManager.versions');
  const toastRef = useTranslationsToast();
  const [publishOpen, setPublishOpen] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<VersionRow | null>(null);
  const [restoring, setRestoring] = useState(false);

  const refresh = () => router.refresh();

  const syncLabel = (status: SyncStatus) => t(`sync.${status}`);

  const onConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      await restoreVersion(pendingRestore.id);
      toastRef.current?.show({ severity: 'success', summary: t('toast.restored'), detail: t('toast.restoredDetail', { n: pendingRestore.versionNumber }), life: 3000 });
      setPendingRestore(null);
      refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: t('toast.restoreFailed'), detail: e instanceof Error ? e.message : t('toast.unknown'), life: 4000 });
    } finally {
      setRestoring(false);
    }
  };

  const onRetry = async (v: VersionRow) => {
    try {
      await retryVersionSync(v.id);
      toastRef.current?.show({ severity: 'success', summary: t('toast.syncQueued'), detail: t('toast.syncQueuedDetail'), life: 3000 });
      refresh();
    } catch (e) {
      toastRef.current?.show({ severity: 'error', summary: t('toast.retryFailed'), detail: e instanceof Error ? e.message : t('toast.unknown'), life: 4000 });
    }
  };

  return (
    <div style={{ padding: 24, maxWidth: 980, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--tm-text)', margin: 0 }}>{t('title')}</h2>
        <p style={{ fontSize: 13, color: 'var(--tm-text-3)', margin: '4px 0 0' }}>{t('subtitle')}</p>
      </header>

      {pendingDrafts > 0 && (
        <div
          className="tm-action-row"
          style={{
            background: '#fff',
            border: '1.5px solid var(--tm-border)',
            borderRadius: 10,
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ width: 40, height: 40, borderRadius: 9, background: '#f0f3fa', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Icon name="pencil" size={20} color="var(--tm-text-3)" />
            </div>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--tm-text)', fontSize: 14 }}>{t('currentDraft')}</div>
              <div style={{ fontSize: 12, color: 'var(--tm-text-3)', marginTop: 2 }}>{t('pendingChanges', { count: pendingDrafts })}</div>
            </div>
          </div>
          <Btn variant="publish" icon="publish" badge={pendingDrafts} onClick={() => setPublishOpen(true)}>
            {t('publishVersion')}
          </Btn>
        </div>
      )}

      {initialVersions.length === 0 ? (
        <EmptyState
          icon="layers"
          title={t('empty.title')}
          message={t('empty.message')}
          action={
            pendingDrafts > 0 ? (
              <Btn variant="publish" icon="publish" onClick={() => setPublishOpen(true)}>
                {t('publishVersion')}
              </Btn>
            ) : undefined
          }
        />
      ) : (
        <section style={{ background: '#fff', border: '1px solid var(--tm-border)', borderRadius: 10, overflow: 'hidden' }}>
          {/* Desktop table */}
          <div className="tm-table-desktop tm-hscroll">
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
              <thead style={{ background: '#fafbfd' }}>
                <tr>
                  <Th>{t('col.number')}</Th>
                  <Th>{t('col.label')}</Th>
                  <Th>{t('col.published')}</Th>
                  <Th>{t('col.by')}</Th>
                  <Th>{t('col.keys')}</Th>
                  <Th>{t('col.sync')}</Th>
                  <Th>{t('col.actions')}</Th>
                </tr>
              </thead>
              <tbody>
                {initialVersions.map((v) => (
                  <tr key={v.id} style={{ borderTop: '1px solid var(--tm-border-light)' }}>
                    <Td style={{ fontFamily: 'var(--tm-mono)', fontWeight: 700 }}>v{v.versionNumber}</Td>
                    <Td>{v.label ?? <span style={{ color: 'var(--tm-text-3)', fontStyle: 'italic' }}>{t('noLabel')}</span>}</Td>
                    <Td style={{ whiteSpace: 'nowrap' }}>{v.publishedAt ? new Date(v.publishedAt).toLocaleString() : '—'}</Td>
                    <Td>{v.publishedBy ?? '—'}</Td>
                    <Td style={{ fontFamily: 'var(--tm-mono)', fontWeight: 600 }}>{v.keyCount.toLocaleString()}</Td>
                    <Td>
                      <SyncBadge status={v.syncStatus} label={syncLabel(v.syncStatus)} />
                      {v.syncError && (
                        <div style={{ fontSize: 11, color: 'var(--tm-danger)', marginTop: 4 }}>{v.syncError}</div>
                      )}
                    </Td>
                    <Td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <Btn variant="outline" size="sm" icon="undo" onClick={() => setPendingRestore(v)}>
                          {t('restore')}
                        </Btn>
                        {v.syncStatus === 'FAILED' && (
                          <Btn variant="outline" size="sm" icon="refresh" onClick={() => void onRetry(v)}>
                            {t('retrySync')}
                          </Btn>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="tm-table-mobile-cards">
            <div className="tm-card-list">
              {initialVersions.map((v) => (
                <div key={v.id} className="tm-card">
                  <div className="tm-card-row">
                    <span style={{ fontFamily: 'var(--tm-mono)', fontWeight: 700, fontSize: 14 }}>v{v.versionNumber}</span>
                    <SyncBadge status={v.syncStatus} label={syncLabel(v.syncStatus)} />
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--tm-text)' }}>
                    {v.label ?? <span style={{ color: 'var(--tm-text-3)', fontStyle: 'italic' }}>{t('noLabel')}</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--tm-text-3)' }}>
                    {v.publishedAt ? new Date(v.publishedAt).toLocaleString() : '—'} · {v.publishedBy ?? '—'} · {t('col.keys')}: {v.keyCount.toLocaleString()}
                  </div>
                  {v.syncError && <div style={{ fontSize: 11, color: 'var(--tm-danger)' }}>{v.syncError}</div>}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Btn variant="outline" size="sm" icon="undo" onClick={() => setPendingRestore(v)}>
                      {t('restore')}
                    </Btn>
                    {v.syncStatus === 'FAILED' && (
                      <Btn variant="outline" size="sm" icon="refresh" onClick={() => void onRetry(v)}>
                        {t('retrySync')}
                      </Btn>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <PublishDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onPublished={refresh}
      />

      <ConfirmDialog
        open={pendingRestore !== null}
        title={t('restoreDialog.title')}
        body={pendingRestore ? t('restoreDialog.body', { n: pendingRestore.versionNumber }) : ''}
        confirmLabel={t('restoreDialog.confirm')}
        cancelLabel={t('restoreDialog.cancel')}
        variant="primary"
        busy={restoring}
        onConfirm={() => void onConfirmRestore()}
        onClose={() => setPendingRestore(null)}
      />
    </div>
  );
}

const Th = ({ children }: { children: React.ReactNode }) => (
  <th
    style={{
      textAlign: 'left',
      padding: '10px 16px',
      fontSize: 11,
      fontWeight: 600,
      color: 'var(--tm-text-3)',
      letterSpacing: '0.05em',
      textTransform: 'uppercase',
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </th>
);

const Td = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--tm-text)', verticalAlign: 'middle', ...style }}>{children}</td>
);
