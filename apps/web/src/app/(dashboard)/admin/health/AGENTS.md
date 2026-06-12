# Health module (`/admin/health`)

Operational dashboards for system health. Two read-only, auto-refreshing panels:
the main DB + queue health screen, and a focused offline-sync telemetry sub-page.
No mutations — pure polling views.

## Structure

```
health/
├── page.tsx                  # RSC; metadata only → renders <HealthClient/>
├── health-client.tsx         # 'use client' — polls GET /api/health (DB) + GET /api/admin/queues
│                             #   (BullMQ stats: waiting/active/failed/delayed/completed per queue),
│                             #   30s auto-refresh + manual refresh, fullWidthPage chrome.
└── sync/
    ├── page.tsx              # RSC → <HealthSyncClient/> (TELE-003, reuses /admin/health chrome)
    └── health-sync-client.tsx# 'use client' — polls GET /api/admin/health/sync: 24h per-entity
                              #   sync counters (applied/conflict/dead/dropped), top conflicts,
                              #   dead-op + parent-drop metrics, recent connectivity transitions.
```

## Conventions

- **i18n:** main panel `useTranslations('adminPages')` → `health.*`; sync panel
  `useTranslations('adminPages.healthSync')`.
- **Endpoints:** `GET /api/health` (public-ish DB ping), `GET /api/admin/queues` (queue stats),
  `GET /api/admin/health/sync` (admin-only sync telemetry). All plain `fetch` with
  `credentials: 'include'`; main panel uses `Promise.allSettled` so one failing source degrades
  gracefully. 30s `setInterval` refresh on both panels.
- **Server gate:** admin routes restrict by role (`admin` / `super_admin`). Sync telemetry is
  sourced from the offline-sync subsystem; queue stats from `server/services/health.service.ts`
  (`admin-health-sync` covered by tests).
- **No DB models owned** by this UI module and no modal — it only reads aggregated telemetry.

## Notes

- Both clients render via `fullWidthPage` + breadcrumb; the sync page intentionally mirrors the
  main page's chrome for consistency.
