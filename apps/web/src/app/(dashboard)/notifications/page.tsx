'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { listNotifications, markRead, markAllRead, type NotificationItem } from '@/lib/api/notifications';
import { ApiError } from '@/lib/api/client';
import { NotificationDetailModal } from '@/components/notifications/NotificationDetailModal';

type NotificationsPage = Awaited<ReturnType<typeof listNotifications>>;
const TYPE_COLORS: Record<number, { bg: string; color: string }> = {
  1: { bg: '#dbeafe', color: '#1e40af' },
  2: { bg: '#d1fae5', color: '#065f46' },
  3: { bg: '#fef3c7', color: '#92400e' },
  4: { bg: '#fee2e2', color: '#991b1b' },
};

export default function NotificationsPage() {
  const router = useRouter();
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
      const prev = queryClient.getQueryData<NotificationsPage>(queryKey);
      queryClient.setQueryData<NotificationsPage>(queryKey, (old) =>
        old
          ? {
              ...old,
              items: old.items.map((n) => (n.id === id ? { ...n, read: true } : n)),
              unreadCount: Math.max(0, old.unreadCount - 1),
            }
          : old,
      );
      return { prev };
    },
    onError: (_e, _id, ctx) => { if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev); },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => markAllRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<NotificationsPage>(queryKey);
      queryClient.setQueryData<NotificationsPage>(queryKey, (old) =>
        old ? { ...old, items: old.items.map((n) => ({ ...n, read: true })), unreadCount: 0 } : old,
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev); },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  function onMarkRead(id: string) { markReadMutation.mutate(id); }
  function onMarkAllRead() { markAllMutation.mutate(); }

  function onClickItem(item: NotificationItem) {
    if (!item.read) onMarkRead(item.id);
    // Show the detail in a modal instead of navigating away.
    setSelected(item);
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}><Link href="/">{t('notifications.homeLink')}</Link> / {t('notifications.title')}</p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{t('notifications.title')}</h1>
          {unreadCount > 0 && <span style={styles.unreadBadge}>{t('notifications.unreadBadge', { count: unreadCount })}</span>}
        </div>
      </header>

      <div style={styles.toolbar}>
        <label style={styles.checkLabel}>
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
          {t('notifications.unreadOnly')}
        </label>
        {unreadCount > 0 && (
          <button type="button" style={styles.markAllBtn} onClick={onMarkAllRead}>
            {t('notifications.markAllRead')}
          </button>
        )}
      </div>

      {error && <div style={styles.error}>{error}</div>}
      {loading && <p style={styles.muted}>{t('notifications.loading')}</p>}
      {!loading && items.length === 0 && <p style={styles.muted}>{t('notifications.empty')}</p>}

      {items.length > 0 && (
        <div style={styles.list}>
          {items.map((item) => {
            const typeStyle = TYPE_COLORS[item.type] ?? { bg: '#dbeafe', color: '#1e40af' };
            return (
              <div
                key={item.id}
                style={{ ...styles.card, ...(item.read ? {} : styles.cardUnread) }}
                onClick={() => onClickItem(item)}
              >
                <div style={styles.cardTop}>
                  <span style={{ ...styles.typeBadge, background: typeStyle.bg, color: typeStyle.color }}>
                    {TYPE_LABELS[item.type] ?? 'Info'}
                  </span>
                  <span style={styles.cardTime}>{new Date(item.createdAt).toLocaleString()}</span>
                  {!item.read && (
                    <button
                      type="button"
                      style={styles.readBtn}
                      onClick={(e) => { e.stopPropagation(); onMarkRead(item.id); }}
                    >
                      {t('notifications.markRead')}
                    </button>
                  )}
                </div>
                <p style={styles.cardTitle}>{item.title}</p>
                <p style={styles.cardBody}>{item.body}</p>
                {item.link && <p style={styles.cardLink}>{item.link}</p>}
              </div>
            );
          })}
        </div>
      )}
      <NotificationDetailModal
        notification={selected}
        onClose={() => setSelected(null)}
        onGoToLink={(l) => {
          setSelected(null);
          router.push(l);
        }}
      />
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 20 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  unreadBadge: { background: '#dc2626', color: '#fff', fontSize: 12, fontWeight: 700, borderRadius: 10, padding: '2px 8px' },
  toolbar: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 },
  checkLabel: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, cursor: 'pointer' },
  markAllBtn: { background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '5px 10px', fontSize: 13, cursor: 'pointer', color: 'var(--color-primary)', marginLeft: 'auto' },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', marginBottom: 12 },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  list: { display: 'flex', flexDirection: 'column', gap: 8 },
  card: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '12px 14px', cursor: 'pointer' },
  cardUnread: { borderLeft: '3px solid var(--color-primary)', background: 'color-mix(in srgb, var(--color-primary) 3%, transparent)' },
  cardTop: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 },
  typeBadge: { display: 'inline-block', padding: '1px 7px', borderRadius: 8, fontSize: 11, fontWeight: 500 },
  cardTime: { fontSize: 12, color: 'var(--color-muted)', marginLeft: 'auto' },
  readBtn: { background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--color-primary)', flexShrink: 0 },
  cardTitle: { margin: '0 0 4px', fontSize: 14, fontWeight: 600 },
  cardBody: { margin: 0, fontSize: 13, color: 'var(--color-muted)', lineHeight: 1.5 },
  cardLink: { margin: '4px 0 0', fontSize: 12, color: 'var(--color-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
};
