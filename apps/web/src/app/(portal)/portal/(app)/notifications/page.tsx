'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useNotifications } from '@/hooks/portal/useNotifications';
import { Card } from '@/components/portal/ui/Card';
import { Button } from '@/components/portal/ui/Button';
import { Tabs } from '@/components/portal/ui/Tabs';
import { EmptyState } from '@/components/portal/ui/EmptyState';
import { Skeleton } from '@/components/portal/ui/Skeleton';
import { Icon } from '@/components/portal/ui/Icon';
import type { NotificationDto } from '@/server/services/portal-notifications.service';

// ── Relative time ─────────────────────────────────────────────────────────────

type RelativeTimeFn = (key: string, params?: Record<string, number>) => string;

function formatRelativeTime(isoDate: string, t: RelativeTimeFn): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return t('justNow');
  if (diffMin < 60) return t('minutesAgo', { count: diffMin });
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t('hoursAgo', { count: diffHr });
  return t('daysAgo', { count: Math.floor(diffHr / 24) });
}

// ── Notification type → icon ──────────────────────────────────────────────────

const TYPE_ICON: Record<string, string> = {
  form: 'fileText',
  document: 'folder',
  event: 'calendar',
  message: 'message',
  alert: 'alertCircle',
  info: 'info',
};

function notifIcon(type: string): string {
  return TYPE_ICON[type] ?? 'bell';
}

// ── Notification item ─────────────────────────────────────────────────────────

function NotificationItem({
  notification,
  onMarkRead,
  t,
}: {
  notification: NotificationDto;
  onMarkRead: (id: string) => void;
  t: RelativeTimeFn;
}) {
  const isUnread = notification.readAt === null;

  return (
    <li
      style={{
        display: 'flex',
        gap: 12,
        padding: '14px 0',
        borderBottom: '1px solid var(--border)',
        opacity: isUnread ? 1 : 0.7,
      }}
    >
      {/* Icon tile */}
      <div
        style={{
          flexShrink: 0,
          width: 36,
          height: 36,
          borderRadius: 'var(--r-md)',
          background: isUnread ? 'var(--primary-soft)' : 'var(--bg-subtle)',
          display: 'grid',
          placeItems: 'center',
          color: isUnread ? 'var(--primary)' : 'var(--fg-tertiary)',
        }}
      >
        <Icon name={notifIcon(notification.type)} size={18} />
      </div>

      {/* Content */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 8,
          }}
        >
          <span
            style={{
              fontSize: 14,
              fontWeight: isUnread ? 600 : 400,
              color: 'var(--fg-primary)',
              lineHeight: 1.4,
            }}
          >
            {notification.title}
          </span>
          {isUnread && (
            <button
              type="button"
              onClick={() => onMarkRead(notification.id)}
              aria-label="Mark as read"
              style={{
                flexShrink: 0,
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: 'var(--primary)',
                border: 'none',
                cursor: 'pointer',
                marginTop: 4,
                padding: 0,
              }}
            />
          )}
        </div>

        {notification.body ? (
          <p
            style={{
              margin: '4px 0 0',
              fontSize: 13,
              color: 'var(--fg-secondary)',
              lineHeight: 1.5,
            }}
          >
            {notification.body}
          </p>
        ) : null}

        <div style={{ marginTop: 6, fontSize: 12, color: 'var(--fg-tertiary)' }}>
          {formatRelativeTime(notification.createdAt, t)}
        </div>
      </div>
    </li>
  );
}

// ── Skeleton rows ─────────────────────────────────────────────────────────────

function NotificationSkeletons() {
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {[0, 1, 2, 3].map((i) => (
        <li
          key={i}
          style={{
            display: 'flex',
            gap: 12,
            padding: '14px 0',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <Skeleton w={36} h={36} r={8} />
          <div style={{ flex: 1 }}>
            <Skeleton w="60%" h={14} />
            <Skeleton w="80%" h={12} style={{ marginTop: 8 }} />
            <Skeleton w="30%" h={10} style={{ marginTop: 6 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ── Notifications page ────────────────────────────────────────────────────────

const LIMIT = 20;

export default function NotificationsPage() {
  const t = useTranslations('portal.notifications');
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);

  const { notifications, isLoading, unreadCount, markRead, markAllRead, isMarkingAllRead } =
    useNotifications({
      page,
      unreadOnly: tab === 'unread',
    });

  const tabs = [
    { key: 'all', label: t('all') },
    { key: 'unread', label: t('unread'), count: unreadCount > 0 ? unreadCount : undefined },
  ];

  function handleTabChange(key: string) {
    setTab(key as 'all' | 'unread');
    setPage(1);
  }

  const isEmpty = !isLoading && notifications.length === 0;

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 var(--pad-page) 40px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--fg-primary)' }}>
          {t('title')}
        </h1>

        {unreadCount > 0 && (
          <Button
            variant="secondary"
            size="sm"
            icon="checkCircle"
            loading={isMarkingAllRead}
            onClick={() => markAllRead()}
          >
            {t('markAllRead')}
          </Button>
        )}
      </div>

      <Card pad>
        {/* Filter tabs */}
        <Tabs
          tabs={tabs}
          active={tab}
          onChange={handleTabChange}
        />

        {/* List */}
        <div style={{ marginTop: 8 }}>
          {isLoading ? (
            <NotificationSkeletons />
          ) : isEmpty ? (
            <EmptyState
              icon="bell"
              title={tab === 'unread' ? t('emptyUnread') : t('empty')}
            />
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {notifications.map((n) => (
                <NotificationItem
                  key={n.id}
                  notification={n}
                  onMarkRead={markRead}
                  t={t}
                />
              ))}
            </ul>
          )}
        </div>

        {/* Pagination */}
        {!isLoading && notifications.length === LIMIT && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              marginTop: 20,
              gap: 12,
            }}
          >
            {page > 1 && (
              <Button
                variant="ghost"
                size="sm"
                icon="arrowLeft"
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              iconRight="arrowRight"
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
