'use client';

// Notifications inbox — gallium-styled (.g-* design system, consistent with the
// alerts module). Bounded flex column so only the list scrolls (fixed header).
// Clicking a card opens the shared NotificationDetailModal in place.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { listNotifications, markRead, markAllRead, type NotificationItem } from '@/lib/api/notifications';
import { ApiError } from '@/lib/api/client';
import { NotificationDetailModal } from '@/components/notifications/NotificationDetailModal';

type NotificationsData = Awaited<ReturnType<typeof listNotifications>>;

const TYPE: Record<number, { key: string; color: string; bg: string }> = {
  1: { key: 'message', color: 'var(--g-type-message)', bg: 'var(--g-type-message-bg)' },
  2: { key: 'notification', color: 'var(--g-type-notification)', bg: 'var(--g-type-notification-bg)' },
  3: { key: 'warning', color: 'var(--g-type-warning)', bg: 'var(--g-type-warning-bg)' },
  4: { key: 'error', color: 'var(--g-type-error)', bg: 'var(--g-type-error-bg)' },
};

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const t = useTranslations('dashboardPages');
  const TYPE_LABELS: Record<number, string> = {
    1: t('notifications.typeInfo'),
    2: t('notifications.typeSuccess'),
    3: t('notifications.typeWarning'),
    4: t('notifications.typeError'),
  };
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selected, setSelected] = useState<NotificationItem | null>(null);

  const queryKey = ['notifications', { unreadOnly }] as const;
  const query = useQuery({
    queryKey,
    queryFn: () => listNotifications({ unread: unreadOnly, limit: 50 }),
  });

  const items = query.data?.items ?? [];
  const unreadCount = query.data?.unreadCount ?? 0;
  const loading = query.isPending;
  const error = query.isError
    ? query.error instanceof ApiError
      ? `Error ${query.error.status}: ${query.error.code}`
      : 'Failed to load.'
    : null;

  // Optimistic: flip read flags in the cache, roll back on failure.
  const markReadMutation = useMutation({
    mutationFn: (id: string) => markRead(id),
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<NotificationsData>(queryKey);
      queryClient.setQueryData<NotificationsData>(queryKey, (old) =>
        old
          ? {
              ...old,
              items: old.items.map((n) => (n.id === id ? { ...n, read: true } : n)),
              unreadCount: Math.max(0, old.unreadCount - 1),
            }
          : old,
      );
      // Keep the topbar bell's shared unread-count query in sync instantly.
      queryClient.setQueryData<number>(['notifications', 'unread-count'], (n) =>
        typeof n === 'number' ? Math.max(0, n - 1) : n,
      );
      return { prev };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => markAllRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<NotificationsData>(queryKey);
      queryClient.setQueryData<NotificationsData>(queryKey, (old) =>
        old ? { ...old, items: old.items.map((n) => ({ ...n, read: true })), unreadCount: 0 } : old,
      );
      // Keep the topbar bell's shared unread-count query in sync instantly.
      queryClient.setQueryData<number>(['notifications', 'unread-count'], 0);
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  function onMarkRead(id: string) {
    markReadMutation.mutate(id);
  }
  function onClickItem(item: NotificationItem) {
    if (!item.read) onMarkRead(item.id);
    setSelected(item);
  }

  return (
    <main
      className="fade-in"
      style={{ padding: '24px 20px 0', height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}
    >
      {/* ── Fixed header ── */}
      <div style={{ flex: '0 0 auto' }}>
        <div className="g-breadcrumb">
          {/* biome-ignore lint/a11y/useValidAnchor: decorative breadcrumb root, not a nav link (matches the alerts module) */}
          <a>Gallium</a>
          <span className="sep">/</span>
          <span>{t('notifications.title')}</span>
        </div>
        <div className="g-page-head">
          <div>
            <h1 className="g-page-title">{t('notifications.title')}</h1>
            <div className="g-page-sub">{t('notifications.subtitle')}</div>
          </div>
          {unreadCount > 0 && (
            <button type="button" className="g-btn g-btn-secondary" onClick={() => markAllMutation.mutate()}>
              {t('notifications.markAllRead')}
            </button>
          )}
        </div>
        <hr className="g-divider" />
        <div className="g-toolbar">
          <div className="g-segment">
            <button type="button" className={!unreadOnly ? 'active' : ''} onClick={() => setUnreadOnly(false)}>
              {t('notifications.filterAll')}
            </button>
            <button type="button" className={unreadOnly ? 'active' : ''} onClick={() => setUnreadOnly(true)}>
              {t('notifications.filterUnread')}
            </button>
          </div>
          {unreadCount > 0 && (
            <span className="g-tag g-tag-outline">{t('notifications.unreadBadge', { count: unreadCount })}</span>
          )}
        </div>
      </div>

      {/* ── Scrollable list (only region that scrolls) ── */}
      <div className="g-scroll" style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto', paddingBottom: 24 }}>
        {error && (
          <div className="g-error-box" style={{ alignItems: 'center' }}>
            <div className="eb-title">{error}</div>
          </div>
        )}

        {loading && (
          <div className="g-cards">
            {Array.from({ length: 6 }).map((_, i) => (
              <div className="g-alert-card" key={i} style={{ cursor: 'default' }}>
                <div className="g-skel" style={{ width: 90, height: 20, borderRadius: 6 }} />
                <div className="g-skel" style={{ width: '85%', height: 16, margin: '12px 0 8px' }} />
                <div className="g-skel" style={{ width: '100%', height: 12, marginBottom: 6 }} />
                <div className="g-skel" style={{ width: '60%', height: 12 }} />
              </div>
            ))}
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="g-card g-empty">
            <div className="g-empty-ico">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
            </div>
            <div className="g-empty-title">{t('notifications.empty')}</div>
          </div>
        )}

        {!loading && items.length > 0 && (
          <div className="g-cards">
            {items.map((item) => {
              const meta = TYPE[item.type] ?? { key: 'message', color: 'var(--g-type-message)', bg: 'var(--g-type-message-bg)' };
              return (
                <div
                  key={item.id}
                  className={`g-alert-card t-${meta.key}${item.read ? '' : ' selected'}`}
                  onClick={() => onClickItem(item)}
                >
                  <div className="ac-head">
                    <span className="g-tag" style={{ color: meta.color, background: meta.bg }}>
                      {TYPE_LABELS[item.type] ?? TYPE_LABELS[1]}
                    </span>
                    {!item.read && (
                      <span
                        aria-hidden="true"
                        style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--g-primary)' }}
                      />
                    )}
                    <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--g-muted)' }}>
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="ac-title">{item.title}</div>
                  <div className="ac-body">{item.body}</div>
                  {!item.read && (
                    <div className="ac-foot">
                      <button
                        type="button"
                        className="g-btn g-btn-text g-btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMarkRead(item.id);
                        }}
                      >
                        {t('notifications.markRead')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <NotificationDetailModal
        notification={selected}
        onClose={() => setSelected(null)}
        onGoToLink={(l) => {
          setSelected(null);
          window.location.assign(l);
        }}
      />
    </main>
  );
}
