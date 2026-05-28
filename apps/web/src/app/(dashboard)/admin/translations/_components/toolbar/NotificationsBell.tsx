'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { OverlayPanel } from 'primereact/overlaypanel';
import { listNotifications, markAllNotificationsRead, type NotificationsResponse } from '@/lib/api/translations';
import { Btn } from '../ui';

export interface NotificationsBellProps {
  /** Opens the bulk-review dialog for the given batch (FR-UX-11). */
  onReviewBatch?: (batchId: string) => void;
}

export function NotificationsBell({ onReviewBatch }: NotificationsBellProps = {}) {
  const opRef = useRef<OverlayPanel>(null);
  const router = useRouter();
  const [data, setData] = useState<NotificationsResponse>({ items: [], unread: 0 });
  const t = useTranslations('translationManager.notifications');
  const tAria = useTranslations('translationManager.shell.aria');

  const refresh = async () => {
    try {
      const res = await listNotifications();
      setData(res);
    } catch {
      // ignore
    }
  };

  // `refresh` is intentionally recreated each render — re-running the
  // effect would tear down the interval every tick, so we mount-once.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, []);

  const onMarkAll = async () => {
    await markAllNotificationsRead();
    await refresh();
  };

  return (
    <>
      <Btn
        variant="ghost"
        icon="bell"
        onClick={(e) => opRef.current?.toggle(e)}
        badge={data.unread > 0 ? data.unread : undefined}
        aria-label={tAria('notifications')}
      />
      <OverlayPanel ref={opRef} style={{ width: 360 }} aria-label={t('title')}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <strong style={{ fontSize: 13, color: 'var(--tm-text)' }}>{t('title')}</strong>
          <button
            type="button"
            onClick={onMarkAll}
            disabled={data.unread === 0}
            style={{
              border: 'none',
              background: 'none',
              cursor: data.unread === 0 ? 'default' : 'pointer',
              color: data.unread === 0 ? 'var(--tm-text-3)' : 'var(--tm-accent)',
              fontSize: 12,
              fontFamily: 'var(--tm-font)',
            }}
          >
            {t('markAllRead')}
          </button>
        </div>
        {data.items.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--tm-text-3)', padding: 12, textAlign: 'center' }}>
            {t('empty')}
          </div>
        )}
        <div style={{ maxHeight: 360, overflowY: 'auto' }}>
          {data.items.map((n) => {
            // AI_JOB_DONE notifications surface a "Review pending AI translations"
            // action — clicking it opens the bulk-review dialog if the batch
            // metadata is present. AI_CHECK_DONE links to the AI Reports page.
            const meta = (n.metadata ?? null) as {
              batchId?: string;
              kind?: string;
              checkType?: string;
            } | null;
            const isAiReview =
              n.type === 'AI_JOB_DONE' &&
              meta?.kind === 'generate-translations' &&
              typeof meta?.batchId === 'string';
            const isAiCheckDone = n.type === 'AI_CHECK_DONE';
            const onNotificationClick = () => {
              if (isAiCheckDone) {
                router.push('/admin/translations/ai-reports');
                opRef.current?.hide();
              }
            };
            return (
              <div
                key={n.id}
                onClick={onNotificationClick}
                style={{
                  padding: '8px 10px',
                  borderBottom: '1px solid var(--tm-border-light)',
                  background: n.isRead ? '#fff' : '#f5f7ff',
                  cursor: isAiCheckDone ? 'pointer' : 'default',
                }}
              >
                <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginBottom: 3 }}>
                  {n.type} · {new Date(n.createdAt).toLocaleString()}
                </div>
                <div style={{ fontSize: 13, color: 'var(--tm-text)' }}>{n.message}</div>
                {isAiReview && onReviewBatch && meta?.batchId && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReviewBatch(meta.batchId as string);
                      opRef.current?.hide();
                    }}
                    style={{
                      marginTop: 4,
                      fontSize: 11,
                      padding: '3px 8px',
                      borderRadius: 4,
                      border: 'none',
                      background: 'var(--tm-ai)',
                      color: '#fff',
                      cursor: 'pointer',
                      fontFamily: 'var(--tm-font)',
                    }}
                  >
                    {t('openReview')}
                  </button>
                )}
                {isAiCheckDone && (
                  <div style={{ marginTop: 4, fontSize: 11, color: 'var(--tm-accent)' }}>
                    {t('openReport')} →
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </OverlayPanel>
    </>
  );
}
