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

// Sync-status pill palette aligned to the prototype `syncMap` (secondary.jsx
// lines 13–17): synced → success, failed → danger, pending/in-progress → info.
const SYNC_CFG: Record<SyncStatus, { c: string; bg: string; icon: IconName }> = {
  COMPLETED: { c: 'var(--tm-success)', bg: 'var(--tm-success-light)', icon: 'checkCircle' },
  FAILED: { c: 'var(--tm-danger)', bg: 'var(--tm-danger-light)', icon: 'warning' },
  PENDING: { c: 'var(--tm-info)', bg: 'var(--tm-info-light)', icon: 'refresh' },
  IN_PROGRESS: { c: 'var(--tm-info)', bg: 'var(--tm-info-light)', icon: 'refresh' },
};

function SyncBadge({ status, label }: { status: SyncStatus; label: string }) {
  const c = SYNC_CFG[status] ?? SYNC_CFG.PENDING;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '4px 9px',
        borderRadius: 99,
        background: c.bg,
        color: c.c,
        fontSize: 11.5,
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      <Icon name={c.icon} size={12} color="currentColor" />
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

  // Relative timestamp (prototype `timeAgo`, secondary.jsx lines 3–9) using the
  // real publish date and localized labels — no fixed clock, no hardcoded text.
  const timeAgo = (iso: string | null) => {
    if (!iso) return '—';
    const d = new Date(iso);
    const days = Math.round((Date.now() - d.getTime()) / 86400000);
    if (days <= 0) return t('timeAgo.today');
    if (days === 1) return t('timeAgo.yesterday');
    return t('timeAgo.daysAgo', { days });
  };

  const onConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      await restoreVersion(pendingRestore.id);
      toastRef.current?.show({
        severity: 'success',
        summary: t('toast.restored'),
        detail: t('toast.restoredDetail', { n: pendingRestore.versionNumber }),
        life: 3000,
      });
      setPendingRestore(null);
      refresh();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.restoreFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    } finally {
      setRestoring(false);
    }
  };

  const onRetry = async (v: VersionRow) => {
    try {
      await retryVersionSync(v.id);
      toastRef.current?.show({
        severity: 'success',
        summary: t('toast.syncQueued'),
        detail: t('toast.syncQueuedDetail'),
        life: 3000,
      });
      refresh();
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.retryFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    }
  };

  // The most recent published version is the "current" one (it backs the live
  // JSON). initialVersions is ordered newest-first by the service.
  const currentId =
    initialVersions.find((v) => v.status === 'PUBLISHED')?.id ?? initialVersions[0]?.id;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        flex: 1,
        minHeight: 0,
        width: '100%',
      }}
    >
      <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div
          className="tm-action-row"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--tm-text)' }}>
              {t('title')}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--tm-text-2)' }}>
              {t('subtitle')}
            </p>
          </div>
          <Btn
            variant="publish"
            icon="publish"
            badge={pendingDrafts > 0 ? pendingDrafts : undefined}
            onClick={() => setPublishOpen(true)}
          >
            {t('publish')}
          </Btn>
        </div>

        {pendingDrafts > 0 && (
          <div
            style={{
              background: 'var(--tm-surface)',
              border: '1px solid var(--tm-border)',
              borderRadius: 14,
              boxShadow: 'var(--tm-sh-sm)',
              padding: '15px 18px',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 11,
                background: 'var(--tm-accent-tint)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                color: 'var(--tm-accent)',
              }}
            >
              <Icon name="pencil" size={18} color="currentColor" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, color: 'var(--tm-text)', fontSize: 14 }}>
                {t('currentDraft')}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--tm-text-3)', marginTop: 2 }}>
                {t('pendingChanges', { count: pendingDrafts })}
              </div>
            </div>
          </div>
        )}
      </div>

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
        <div
          style={{
            background: 'var(--tm-surface)',
            border: '1px solid var(--tm-border)',
            borderRadius: 14,
            boxShadow: 'var(--tm-sh-sm)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
          }}
        >
          <div
            className="tm-list-head"
            style={{
              display: 'grid',
              gridTemplateColumns: '44px minmax(140px, 1fr) auto auto auto',
              gap: 16,
              padding: '11px 18px',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: 'var(--tm-text-3)',
            }}
          >
            <span>{t('col.version')}</span>
            <span>{t('col.label')}</span>
            <span>{t('col.summary')}</span>
            <span>{t('col.sync')}</span>
            <span>{t('col.actions')}</span>
          </div>
          <div className="tm-scroll" style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
            {initialVersions.map((v, i) => {
              const isCurrent = v.id === currentId;
              return (
                <div
                  key={v.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '44px minmax(140px, 1fr) auto auto auto',
                    gap: 16,
                    alignItems: 'center',
                    padding: '15px 18px',
                    borderBottom:
                      i < initialVersions.length - 1 ? '1px solid var(--tm-border-light)' : 'none',
                    background: isCurrent ? 'var(--tm-accent-tint)' : 'transparent',
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 11,
                      background: isCurrent ? 'var(--tm-accent)' : 'var(--tm-surface-2)',
                      border: isCurrent ? 'none' : '1px solid var(--tm-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: isCurrent ? '#fff' : 'var(--tm-text-2)',
                      fontWeight: 700,
                      fontSize: 13,
                      fontFamily: 'var(--tm-mono)',
                      flexShrink: 0,
                    }}
                  >
                    v{v.versionNumber}
                  </div>
                  <div style={{ minWidth: 140 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--tm-text)' }}>
                        {v.label ?? (
                          <span
                            style={{
                              fontStyle: 'italic',
                              color: 'var(--tm-text-3)',
                              fontWeight: 500,
                            }}
                          >
                            {t('noLabel')}
                          </span>
                        )}
                      </span>
                      {isCurrent && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 9px',
                            borderRadius: 7,
                            fontSize: 12,
                            fontWeight: 500,
                            color: 'var(--tm-accent)',
                            background: 'var(--tm-accent-light)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t('current')}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--tm-text-3)', marginTop: 3 }}>
                      {t('col.keys')}: {v.keyCount.toLocaleString()} · {v.publishedBy ?? '—'} ·{' '}
                      {timeAgo(v.publishedAt)}
                    </div>
                    {v.syncError && (
                      <div style={{ fontSize: 11.5, color: 'var(--tm-danger)', marginTop: 4 }}>
                        {v.syncError}
                      </div>
                    )}
                  </div>
                  <span style={{ color: 'var(--tm-text-3)' }}>
                    {v.keyCount.toLocaleString()} {t('col.keys')}
                  </span>
                  <SyncBadge status={v.syncStatus} label={syncLabel(v.syncStatus)} />
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {v.syncStatus === 'FAILED' && (
                      <Btn variant="outline" size="sm" icon="refresh" onClick={() => void onRetry(v)}>
                        {t('retrySync')}
                      </Btn>
                    )}
                    {!isCurrent && (
                      <Btn
                        variant="ghost"
                        size="sm"
                        icon="rotate"
                        onClick={() => setPendingRestore(v)}
                      >
                        {t('restore')}
                      </Btn>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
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
