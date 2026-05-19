---
paths:
  - "apps/web/src/server/storage/**/*.ts"
  - "apps/web/src/lib/data/dms-repository.ts"
  - "apps/web/src/app/api/dms/**/*.ts"
---

# Storage (DMS) Rules

## Adapter Interface

```typescript
export interface Storage {
  put(key: string, body: Buffer | Readable, mime: string): Promise<{ key: string; etag: string }>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  presign(key: string, op: 'put' | 'get', ttlSec: number): Promise<string>;
  exists(key: string): Promise<boolean>;
}
```

## Implementations

- `MinioStorage` (the only S3-compatible implementation): MinIO across **all tiers** — dev and prod. No AWS S3, no GCS. Locked 2026-05-12 (`OPEN_DECISIONS.md` 2026-05-12 storage pivot; supersedes 2026-05-09 §1.3).
- `LocalDiskStorage`: out of scope (per `MIGRATION_PLAN.md` §1.3).

## Key Conventions

- Format: `{tenant}/{entity}/{entityId}/{uuid}-{filename}`.
- Example: `default/beneficiary/123/9f8e-passport.pdf`.
- Never use user-controlled paths verbatim. Always strip `..` and slashes.

## Upload Flow

1. Client calls `POST /api/dms` with metadata `{ entityType, entityId, filename, mime, size }`.
2. Server validates and returns `{ key, presignedUrl }`.
3. Client `PUT`s file directly to `presignedUrl` (S3) or to `/api/dms/upload` (Local).
4. Client calls `POST /api/dms/{key}/confirm` with `etag`.
5. Server creates `dms` row (and version).

## Download Flow

1. Client calls `GET /api/dms/{id}` → server checks ACL → returns presigned GET URL or streams from local.
2. Client follows the URL.

## Versioning

- Each `put` creates a new version row in `dms_def`.
- Latest version is what `GET` returns by default.

## Offline (OPFS)

- `DmsRepository` writes to OPFS via a Web Worker when offline.
- On reconnect, `syncEngine` uploads queued files in chronological order.
- Conflict policy: server's version wins; client copy renamed with `(local-conflict)` suffix.

## Limits

- Max upload size: 100 MB (configurable). Reject above.
- Allowed mime types per entity: configured in `dms_def`.
- Virus scan hook (Phase 4): post-upload BullMQ job runs ClamAV.

## NEVER

- Never serve a file directly from the file system without ACL check.
- Never embed signed URLs in HTML (use short-TTL presigned URLs returned by API).
- Never store secrets in object metadata.
