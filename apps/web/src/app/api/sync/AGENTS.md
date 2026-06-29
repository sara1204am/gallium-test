# AGENTS.md — apps/web/src/app/api/sync

Offline **Sync v2** transport: clients push local mutations and pull server changes, with conflict detection and resolution. Every route is `withAuth`.

## Routes

| Method | Path | Service | Purpose |
|---|---|---|---|
| GET | `/api/sync/pull` | `sync.service` | (Legacy single-page shape) pull beneficiary changes since the client cursor |
| GET | `/api/sync/pull/v2` | `sync.service` | V2 envelope (`{pages, serverTime, syncVersion, syncRequired}`) the SharedWorker `SyncEngineCore` actually calls; sets `syncRequired` when the client cursor is past the reconcile horizon |
| POST | `/api/sync/push` | `sync.service` | Apply a batch of client mutations |
| GET | `/api/sync/conflicts` | `sync.service` | List unresolved sync conflicts |
| POST | `/api/sync/conflicts/[id]/resolve` | `sync-conflict.service` | Resolve a single conflict |

## Notes

- Sync-version gating uses `assertSyncV2` / `resolveSyncCutoffMs` re-exported from `@/server/http/with-auth` (defined in `sync-version.ts`).
- `syncRequired` on the pull/v2 response → engine emits `sync_required` → `syncStore` → `<StaleSyncGuard>` forces a full re-sync (blocked while any form is dirty via the `dirtyStore`).
- Presigned upload targets for binary payloads are minted separately at `/api/upload/presign`.
- Client telemetry for the sync engine is ingested at `/api/telemetry/sync`.
