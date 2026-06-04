'use client';

// Polls the current user's alert feed and surfaces arrivals as toasts (no
// WebSocket — locked decision). On new alerts since the last poll it shows an
// info toast ("you have new notifications"); each newly-arrived HIGH-priority
// alert (priority === 3) also gets its own warn toast. The first poll only
// establishes a baseline so pre-existing alerts don't toast on load.
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { fetchAlertFeed } from '@/lib/api/notification-feed';

const POLL_MS = 25_000;

export function NotificationsWatcher() {
  const t = useTranslations('notificationsWatcher');
  const toast = useToast();
  // null until the first poll completes (baseline); then the set of known ids.
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const items = await fetchAlertFeed();
        if (!active) return;
        if (seen.current === null) {
          seen.current = new Set(items.map((i) => i.alertId));
        } else {
          const known = seen.current;
          const fresh = items.filter((i) => !known.has(i.alertId));
          if (fresh.length > 0) {
            toast.info(t('newArrived'), t('newArrivedDetail', { count: fresh.length }));
            for (const hi of fresh.filter((i) => i.priority === 3)) {
              toast.warn(t('highPriority'), hi.title);
            }
            for (const i of fresh) known.add(i.alertId);
          }
        }
      } catch {
        // transient (offline / 401 during navigation) — retry next tick
      } finally {
        if (active) timer = setTimeout(poll, POLL_MS);
      }
    }

    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [t, toast]);

  return null;
}
