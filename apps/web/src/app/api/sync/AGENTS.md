# AGENTS.md — apps/web/src/app/api/sync

Offline **Sync v2** transport: clients push local mutations and pull server changes, with conflict detection and resolution. Every route is `withAuth`.

## Routes

| Method | Path | Service | Purpose |
|---|---|---|---|
| GET | `/api/sync/pull` | `sync.service` | Pull server changes since the client cursor |
| POST | `/api/sync/push` | `sync.service` | Apply a batch of client mutations |
| GET | `/api/sync/conflicts` | `sync-conflict.service` | List unresolved sync conflicts |
| POST | `/api/sync/conflicts/[id]/resolve` | `sync-conflict.service` | Resolve a single conflict |

## Notes

- Sync-version gating uses `assertSyncV2` / `resolveSyncCutoffMs` re-exported from `@/server/http` (`sync-version.ts`).
- Presigned upload targets for binary payloads are minted separately at `/api/upload/presign`.
- Client telemetry for the sync engine is ingested at `/api/telemetry/sync`.
