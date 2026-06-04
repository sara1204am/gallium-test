// Client wrapper for the alert notification feed (polled by NotificationsWatcher).
export interface AlertFeedItem {
  alertId: string;
  title: string;
  priority: number;
  type: number;
  createdAt: string;
  readAt: string | null;
}

export async function fetchAlertFeed(signal?: AbortSignal): Promise<AlertFeedItem[]> {
  const res = await fetch('/api/notifications/alert-feed', { credentials: 'include', signal });
  if (!res.ok) throw new Error(`alert_feed_failed_${res.status}`);
  return (await res.json()) as AlertFeedItem[];
}
