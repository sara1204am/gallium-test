# notifications — Notification detail modal

The shared read-only modal that shows a single notification's full detail.

## Files

- `NotificationDetailModal.tsx` — wraps `@/components/ui/AppDialog`. Renders type dot + title + body + timestamp, with an optional "go to page" action (suppressed for `/admin/alerts/*` links). Takes a `NotificationItem | null` (`@/lib/api/notifications`); renders nothing when null.
- `NotificationDetailModal.test.tsx` — co-located unit test.

## Consumers

`app/(dashboard)/notifications/page.tsx` and `components/NotificationBell/NotificationBell.tsx` (both open it in place rather than navigating).

## Notes

- Presentational; parent owns selection state + navigation via `onClose` / `onGoToLink`.
- i18n namespace: `notificationBell`.
