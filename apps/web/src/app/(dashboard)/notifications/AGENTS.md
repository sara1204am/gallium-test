# Notifications module (inbox)

Single-page notifications inbox, `.g-*` styled (consistent with the alerts
module). Bounded flex column so only the list scrolls; clicking a card opens the
shared detail modal in place.

## Layout

```
notifications/
└── page.tsx   Client page. TanStack Query list (all / unread filter), optimistic
                mark-read / mark-all-read mutations that also keep the topbar
                bell's ['notifications','unread-count'] query in sync. Type
                badges (1 info / 2 success / 3 warning / 4 error). Opens
                <NotificationDetailModal>.
```

Shared modal: `components/notifications/NotificationDetailModal`.
Client API: `lib/api/notifications.ts` (`listNotifications`, `markRead`,
`markAllRead`).

## Backend

- Service `server/services/notification.service.ts` (+ `notifications/`,
  `portal-notifications.service.ts`); repository `notification.repository.ts`.
- Prisma models: `notification` (+ `portal_notification`,
  `translation_notification`).
- API under `/api/notifications/**` (list with `unread`/`limit`, mark-read,
  mark-all-read).

## Conventions

- Uses the `.g-*` design-system classes (g-page-head, g-alert-card, g-toolbar,
  g-segment, g-cards) — match this, not the older PrimeReact/inline style.
- Detail uses `NotificationDetailModal` (not raw `AppDialog`).
- i18n: `useTranslations('dashboardPages')`, key prefix `notifications.*`.
