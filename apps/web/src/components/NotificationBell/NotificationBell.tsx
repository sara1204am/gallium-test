'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { listNotifications, markRead, markAllRead, type NotificationItem } from '@/lib/api/notifications';
import { useNotificationSocket } from '@/hooks/useNotificationSocket';
import { NotificationDetailModal } from '@/components/notifications/NotificationDetailModal';
import { useToast } from '@/context/ToastContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';

const UNREAD_COUNT_KEY = ['notifications', 'unread-count'] as const;

const TYPE_COLORS: Record<number, { bg: string; color: string }> = {
  1: { bg: '#dbeafe', color: '#1e40af' },
  2: { bg: '#d1fae5', color: '#065f46' },
  3: { bg: '#fef3c7', color: '#92400e' },
  4: { bg: '#fee2e2', color: '#991b1b' },
};

const POLL_INTERVAL_MS = 60_000;

// Scoped chrome for the rail fly-out: spring entrance, row hover, themed
// scrollbar — mirrors the theme-picker popover (RailThemePanel) so both rail
// popovers share one dark, saturated-brand aesthetic.
const NOTIF_CSS = `
@keyframes railNotifUpIn{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
.rail-notif::-webkit-scrollbar{width:6px}
.rail-notif::-webkit-scrollbar-thumb{background:rgba(255,255,255,.18);border-radius:4px}
.rail-notif::-webkit-scrollbar-track{background:transparent}
.rail-notif-item{transition:background .12s}
.rail-notif-item:hover{background:rgba(255,255,255,.09) !important}
.rail-notif-link:hover{color:#fff !important}
`;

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
  const queryClient = useQueryClient();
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

  const refreshOpenList = useCallback(async () => {
    try {
      const r = await listNotifications({ limit: 20 });
      setItems(r.items);
    } catch { /* silent */ }
  }, []);

  // WS push keeps the shared count + any open list in sync and surfaces toasts.
  const { status: wsStatus } = useNotificationSocket({
    onNotification: (event) => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      if (openRef.current) void refreshOpenList();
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

  // Unread count is a shared TanStack query (key under 'notifications') so it
  // stays in sync with the /notifications page and the bell's own mutations —
  // all of which invalidate ['notifications']. Polls only when the WS is down.
  const countQuery = useQuery({
    queryKey: UNREAD_COUNT_KEY,
    queryFn: () => listNotifications({ unread: true, limit: 1 }).then((r) => r.unreadCount),
    refetchInterval: wsStatus === 'connected' ? false : POLL_INTERVAL_MS,
  });
  const unread = countQuery.data ?? 0;

  // Fallback toast (WS not delivering): announce a polled unread increase.
  useEffect(() => {
    if (lastUnreadRef.current !== null && unread > lastUnreadRef.current && wsStatus !== 'connected') {
      toast.info(tw('newArrived'), tw('newArrivedDetail', { count: unread - lastUnreadRef.current }));
    }
    lastUnreadRef.current = unread;
  }, [unread, wsStatus, toast, tw]);

  async function openPanel() {
    setOpen(true);
    setLoading(true);
    try {
      const r = await listNotifications({ limit: 20 });
      setItems(r.items);
    } catch { /* silent */ } finally {
      setLoading(false);
    }
  }

  function toggle() {
    if (open) setOpen(false);
    else void openPanel();
  }

  async function onMarkRead(id: string) {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    queryClient.setQueryData<number>(UNREAD_COUNT_KEY, (n) => Math.max(0, (n ?? 1) - 1));
    await markRead(id).catch(() => null);
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  }

  async function onMarkAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    queryClient.setQueryData<number>(UNREAD_COUNT_KEY, 0);
    await markAllRead().catch(() => null);
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  }

  function onClickItem(item: NotificationItem) {
    if (!item.read) void onMarkRead(item.id);
    // Show the detail in a modal instead of navigating away.
    setSelected(item);
    setOpen(false);
  }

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
        <div style={styles.panel} className="rail-notif">
          <style>{NOTIF_CSS}</style>
          <div style={styles.panelHeader}>
            <span style={styles.panelTitle}>{t('title')}</span>
            {unread > 0 && (
              <button type="button" className="rail-notif-link" style={styles.markAllBtn} onClick={onMarkAllRead}>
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
                  className="rail-notif-item"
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
              <button type="button" className="rail-notif-link" style={styles.viewAllBtn} onClick={() => { setOpen(false); router.push('/notifications'); }}>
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
    // The bell lives in the bottom of the 64px sidebar rail, so the dropdown
    // flies out to the RIGHT and is bottom-aligned to the bell (so it never
    // clips off the bottom of the viewport). Styled to match RailThemePanel:
    // dark, saturated-brand chrome with always-white text.
    position: 'absolute',
    bottom: 0,
    left: 'calc(100% + 10px)',
    width: 320,
    maxHeight: 460,
    overflowY: 'auto',
    overflowX: 'hidden',
    background: 'var(--rail-hdr)',
    border: '1px solid rgba(255,255,255,0.18)',
    borderRadius: 12,
    boxShadow: '0 14px 44px rgba(0,0,0,0.45)',
    color: '#fff',
    fontFamily: "'Inter', system-ui, sans-serif",
    zIndex: 100,
    animation: 'railNotifUpIn .18s cubic-bezier(0.34,1.56,0.64,1)',
  },
  panelHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    padding: '11px 14px 9px',
    borderBottom: '1px solid rgba(255,255,255,0.10)',
    position: 'sticky',
    top: 0,
    background: 'var(--rail-hdr)',
    zIndex: 1,
  },
  panelTitle: { fontSize: 10.5, fontWeight: 700, letterSpacing: '.09em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.5)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  markAllBtn: { background: 'none', border: 'none', cursor: 'pointer', fontSize: 11.5, fontWeight: 600, color: 'var(--rail-acc)', fontFamily: 'inherit', padding: 0, whiteSpace: 'nowrap', flexShrink: 0 },
  muted: { color: 'rgba(255,255,255,0.5)', fontSize: 13, padding: '16px 14px', margin: 0, textAlign: 'center' },
  list: { listStyle: 'none', margin: 0, padding: 0 },
  item: { padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.08)', borderLeft: '2px solid transparent' },
  itemUnread: { background: 'rgba(255,255,255,0.05)', borderLeft: '2px solid var(--rail-acc)' },
  itemTop: { display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 },
  typeDot: { width: 8, height: 8, borderRadius: '50%', flexShrink: 0, boxShadow: '0 0 0 2px rgba(255,255,255,0.12)' },
  itemTitle: { fontSize: 13, fontWeight: 500, flex: 1, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  itemTime: { fontSize: 11, color: 'rgba(255,255,255,0.4)', flexShrink: 0 },
  itemBody: { margin: 0, fontSize: 12, color: 'rgba(255,255,255,0.55)', lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },
  panelFooter: { padding: '10px 14px', borderTop: '1px solid rgba(255,255,255,0.10)', textAlign: 'center', position: 'sticky', bottom: 0, background: 'var(--rail-hdr)' },
  viewAllBtn: { background: 'none', border: 'none', cursor: 'pointer', fontSize: 12.5, color: 'var(--rail-acc)', fontWeight: 600, fontFamily: 'inherit', whiteSpace: 'nowrap', padding: 0 },
};
