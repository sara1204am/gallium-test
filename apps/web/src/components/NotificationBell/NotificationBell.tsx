'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { listNotifications, markRead, markAllRead, type NotificationItem } from '@/lib/api/notifications';
import { useNotificationSocket } from '@/hooks/useNotificationSocket';
import { NotificationDetailModal } from '@/components/notifications/NotificationDetailModal';
import { useToast } from '@/context/ToastContext';

const TYPE_COLORS: Record<number, { bg: string; color: string }> = {
  1: { bg: '#dbeafe', color: '#1e40af' },
  2: { bg: '#d1fae5', color: '#065f46' },
  3: { bg: '#fef3c7', color: '#92400e' },
  4: { bg: '#fee2e2', color: '#991b1b' },
};

const POLL_INTERVAL_MS = 60_000;

export function NotificationBell() {
  const router = useRouter();
  const t = useTranslations('notificationBell');
  const tw = useTranslations('notificationsWatcher');
  const toast = useToast();
  // Coalesce a burst of arrivals into one info toast; track unread for the
  // WS-down fallback toast.
  const pendingRef = useRef(0);
  const infoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastUnreadRef = useRef<number | null>(null);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(false);
  openRef.current = open;

  function formatRelativeTime(iso: string): string {
    const diff = Date.now() - new Date(iso).getTime();
    const min = Math.floor(diff / 60000);
    if (min < 1) return t('justNow');
    if (min < 60) return t('minutesAgo', { m: min });
    const hr = Math.floor(min / 60);
    if (hr < 24) return t('hoursAgo', { h: hr });
    return t('daysAgo', { d: Math.floor(hr / 24) });
  }

  const fetchCount = useCallback(async () => {
    try {
      const r = await listNotifications({ unread: true, limit: 1 });
      // Fallback (WS not delivering): announce an unread increase via a toast.
      // The first call only baselines; later interval calls compare.
      if (lastUnreadRef.current !== null && r.unreadCount > lastUnreadRef.current) {
        toast.info(tw('newArrived'), tw('newArrivedDetail', { count: r.unreadCount - lastUnreadRef.current }));
      }
      lastUnreadRef.current = r.unreadCount;
      setUnread(r.unreadCount);
    } catch { /* silent */ }
  }, [toast, tw]);

  async function openPanel() {
    setOpen(true);
    setLoading(true);
    try {
      const r = await listNotifications({ limit: 20 });
      setItems(r.items);
      setUnread(r.unreadCount);
    } catch { /* silent */ } finally {
      setLoading(false);
    }
  }

  function toggle() {
    if (open) {
      setOpen(false);
    } else {
      openPanel();
    }
  }

  async function onMarkRead(id: string) {
    await markRead(id).catch(() => null);
    setItems((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n));
    setUnread((c) => Math.max(0, c - 1));
  }

  async function onMarkAllRead() {
    await markAllRead().catch(() => null);
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
  }

  function onClickItem(item: NotificationItem) {
    if (!item.read) onMarkRead(item.id);
    // Show the detail in a modal instead of navigating away.
    setSelected(item);
    setOpen(false);
  }

  const refreshOpenList = useCallback(async () => {
    try {
      const r = await listNotifications({ limit: 20 });
      setItems(r.items);
      setUnread(r.unreadCount);
    } catch { /* silent */ }
  }, []);

  const { status: wsStatus } = useNotificationSocket({
    onNotification: (event) => {
      setUnread((c) => c + 1);
      if (openRef.current) refreshOpenList();
      // Real-time toast: a per-event warn for high priority + a coalesced
      // "new notifications" info toast for the burst.
      if (event.priority === 3) toast.warn(tw('highPriority'), event.title);
      pendingRef.current += 1;
      if (infoTimerRef.current) clearTimeout(infoTimerRef.current);
      infoTimerRef.current = setTimeout(() => {
        const count = pendingRef.current;
        pendingRef.current = 0;
        if (count > 0) toast.info(tw('newArrived'), tw('newArrivedDetail', { count }));
      }, 800);
    },
  });

  useEffect(() => {
    fetchCount();
    // Only fall back to polling when the WS isn't carrying push events.
    if (wsStatus === 'connected') return;
    const interval = setInterval(fetchCount, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchCount, wsStatus]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div style={styles.wrap} ref={panelRef}>
      <button type="button" style={styles.bell} onClick={toggle} aria-label={t('label')}>
        <BellIcon />
        {unread > 0 && (
          <span style={styles.badge}>{unread > 99 ? '99+' : unread}</span>
        )}
      </button>

      {open && (
        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <span style={styles.panelTitle}>{t('title')}</span>
            {unread > 0 && (
              <button type="button" style={styles.markAllBtn} onClick={onMarkAllRead}>
                {t('markAllRead')}
              </button>
            )}
          </div>
          {loading && <p style={styles.muted}>{t('loading')}</p>}
          {!loading && items.length === 0 && <p style={styles.muted}>{t('empty')}</p>}
          <ul style={styles.list}>
            {items.map((item) => {
              const typeStyle = TYPE_COLORS[item.type] ?? { bg: '#dbeafe', color: '#1e40af' };
              return (
                <li
                  key={item.id}
                  style={{ ...styles.item, ...(item.read ? {} : styles.itemUnread) }}
                  onClick={() => onClickItem(item)}
                >
                  <div style={styles.itemTop}>
                    <span style={{ ...styles.typeDot, background: typeStyle.bg, color: typeStyle.color }} />
                    <span style={styles.itemTitle}>{item.title}</span>
                    <span style={styles.itemTime}>{formatRelativeTime(item.createdAt)}</span>
                  </div>
                  <p style={styles.itemBody}>{item.body}</p>
                </li>
              );
            })}
          </ul>
          {items.length > 0 && (
            <div style={styles.panelFooter}>
              <button type="button" style={styles.viewAllBtn} onClick={() => { setOpen(false); router.push('/notifications'); }}>
                {t('viewAll')}
              </button>
            </div>
          )}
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
    </div>
  );
}

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { position: 'relative', display: 'inline-flex' },
  bell: { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-fg)', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', padding: 6, borderRadius: 'var(--radius)' },
  badge: { position: 'absolute', top: 2, right: 2, background: '#dc2626', color: '#fff', fontSize: 10, fontWeight: 700, borderRadius: 8, minWidth: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' },
  panel: {
    position: 'absolute',
    top: 'calc(100% + 8px)',
    right: 0,
    width: 340,
    maxHeight: 480,
    overflowY: 'auto',
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
    zIndex: 100,
  },
  panelHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', borderBottom: '1px solid var(--color-border)' },
  panelTitle: { fontSize: 14, fontWeight: 600 },
  markAllBtn: { background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--color-primary)' },
  muted: { color: 'var(--color-muted)', fontSize: 13, padding: '12px 14px', margin: 0 },
  list: { listStyle: 'none', margin: 0, padding: 0 },
  item: { padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid var(--color-border)' },
  itemUnread: { background: 'color-mix(in srgb, var(--color-primary) 5%, transparent)' },
  itemTop: { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 },
  typeDot: { width: 8, height: 8, borderRadius: '50%', flexShrink: 0 },
  itemTitle: { fontSize: 13, fontWeight: 500, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  itemTime: { fontSize: 11, color: 'var(--color-muted)', flexShrink: 0 },
  itemBody: { margin: 0, fontSize: 12, color: 'var(--color-muted)', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },
  panelFooter: { padding: '10px 14px', borderTop: '1px solid var(--color-border)', textAlign: 'center' },
  viewAllBtn: { background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--color-primary)', fontWeight: 500 },
};
