# Sync module (offline conflicts)

Narrow slice of the offline-sync engine: a UI to review and resolve unresolved
sync conflicts. Only the `conflicts` sub-route exists here; the engine itself
lives in `lib/sync/` and `server/services/sync*`.

## Layout

```
sync/
└── conflicts/
    ├── page.tsx            RSC shell (breadcrumb + title) → <ConflictsClient>
    └── conflicts-client.tsx  Loads unresolved conflicts, groups flat per-field
                             rows by entity, renders one <SyncConflictCard> each.
                             Resolve → POST /api/sync/conflicts/:id/resolve;
                             overwrite/merge enqueues a follow-up op via the
                             local sync engine (only 'beneficiary' is queueable
                             today; others resolve server-side).
```

Shared leaf: `components/SyncConflictCard`. Engine: `lib/sync/sync-engine`,
offline store `lib/db/offline-db`. CSRF via `lib/csrf`.

## Backend

- Services `server/services/sync-conflict.service.ts`, `sync.service.ts`
  (+ `sync-bfa`, `sync-dms`, `sync-consent`, `sync-form-*`, `sync-registry`);
  repositories `sync.repository.ts`, `sync-telemetry.repository.ts`.
- Prisma models: `sync_conflict`, `sync_op_log`, `sync_telemetry_event`.
- API under `/api/sync/**`: `pull`, `push`, `conflicts`, `conflicts/[id]`
  (resolve).

## Conventions

- No `AppDialog` — resolution happens inline in `SyncConflictCard`.
- i18n: `useTranslations('dashboardPages')`, key prefixes `sync.*`.
- `QUEUEABLE` is currently `{ 'beneficiary' }`; widen it only alongside the engine's
  `offline-db` SyncEntityType + `queueOp` support, or follow-up ops silently no-op.
