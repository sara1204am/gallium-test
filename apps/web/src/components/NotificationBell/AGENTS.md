# NotificationBell — Topbar notification bell

The topbar bell: unread badge + dropdown panel of recent notifications.

## Files

- `NotificationBell.tsx` — bell button with unread badge and a click-away dropdown list. Unread count is a shared TanStack query (`['notifications','unread-count']`) that polls only when the WS is down; live arrivals come from `useNotificationSocket`, coalesced into toasts (`@/context/ToastContext`). Data + mutations via `@/lib/api/notifications` (`listNotifications`, `markRead`, `markAllRead`). Clicking an item opens the shared `NotificationDetailModal`; "view all" routes to `/notifications`.
- `NotificationBell.test.tsx` — co-located unit test.

## Consumers

`components/AppShell/index.tsx` (rendered once in the topbar).

## Notes

- Reuses `@/components/notifications/NotificationDetailModal` for the detail view.
- All `['notifications']` queries are invalidated on mutation/WS events to stay in sync with the `/notifications` page.
- i18n namespaces: `notificationBell`, `notificationsWatcher`. Inline-styled (the `styles` const), not PrimeReact.
