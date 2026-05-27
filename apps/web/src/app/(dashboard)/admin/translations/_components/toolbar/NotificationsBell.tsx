'use client';

import { useEffect, useRef, useState } from 'react';
import { OverlayPanel } from 'primereact/overlaypanel';
import { listNotifications, markAllNotificationsRead, type NotificationsResponse } from '@/lib/api/translations';
import { Btn } from '../ui';

export function NotificationsBell() {
  const opRef = useRef<OverlayPanel>(null);
  const [data, setData] = useState<NotificationsResponse>({ items: [], unread: 0 });

  const refresh = async () => {
    try {
      const res = await listNotifications();
      setData(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, [refresh]);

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
        aria-label="Notifications"
      />
      <OverlayPanel ref={opRef} style={{ width: 360 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <strong style={{ fontSize: 13, color: 'var(--tm-text)' }}>Notifications</strong>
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
            Mark all read
          </button>
        </div>
        {data.items.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--tm-text-3)', padding: 12, textAlign: 'center' }}>
            No notifications yet.
          </div>
        )}
        <div style={{ maxHeight: 360, overflowY: 'auto' }}>
          {data.items.map((n) => (
            <div
              key={n.id}
              style={{
                padding: '8px 10px',
                borderBottom: '1px solid var(--tm-border-light)',
                background: n.isRead ? '#fff' : '#f5f7ff',
              }}
            >
              <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginBottom: 3 }}>
                {n.type} · {new Date(n.createdAt).toLocaleString()}
              </div>
              <div style={{ fontSize: 13, color: 'var(--tm-text)' }}>{n.message}</div>
            </div>
          ))}
        </div>
      </OverlayPanel>
    </>
  );
}
